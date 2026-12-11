create schema roleta_private;

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  mode text check (mode in ('same', 'reshuffle')),
  revision integer not null default 0
);

create table public.group_invites (
  group_id uuid not null references public.groups(id),
  email text not null check (email = lower(btrim(email))
    and char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, email)
);
create index invites_group_user on public.group_invites (group_id, user_id) where user_id is not null;

create table public.players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id),
  name text not null check (char_length(name) between 1 and 60),
  in_lineup boolean not null default true,
  unique (group_id, id)
);
create unique index players_group_name on public.players (group_id, lower(name));

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id),
  mode text not null check (mode in ('same', 'reshuffle')),
  phase text not null check (phase in ('playing', 'waiting', 'ended')),
  participants uuid[] not null check (cardinality(participants) >= 2),
  original_order uuid[] not null,
  queue uuid[] not null,
  round integer not null default 1 check (round >= 1),
  consecutive_skips integer not null default 0 check (consecutive_skips >= 0),
  last_played uuid,
  version integer not null default 1,
  undo jsonb,
  unique (group_id, id),
  foreign key (group_id, last_played) references public.players (group_id, id),
  check ((phase = 'playing' and cardinality(queue) > 0)
      or (phase <> 'playing' and cardinality(queue) = 0))
);
create unique index one_active_session on public.sessions (group_id) where phase <> 'ended';

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id),
  player_id uuid not null,
  kills integer not null check (kills between 0 and 4),
  result text generated always as (
    case when kills < 2 then 'loss' when kills = 2 then 'draw' else 'win' end
  ) stored,
  source text not null check (source in ('queue', 'manual')),
  session_id uuid,
  round integer,
  operation_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (group_id, player_id) references public.players (group_id, id),
  foreign key (group_id, session_id) references public.sessions (group_id, id),
  unique (group_id, operation_id),
  check ((source = 'queue' and session_id is not null and round is not null and operation_id is null)
      or (source = 'manual' and session_id is null and round is null and operation_id is not null))
);
create index matches_group_history on public.matches (group_id, created_at desc, id);

create function roleta_private.is_member(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_invites i join auth.users u on u.id = i.user_id and lower(u.email) = i.email
    where i.group_id = p_group and i.user_id = auth.uid() and u.email_confirmed_at is not null
  );
$$;

alter table public.groups enable row level security;
alter table public.group_invites enable row level security;
alter table public.players enable row level security;
alter table public.sessions enable row level security;
alter table public.matches enable row level security;

create policy member_read on public.groups for select to authenticated using (roleta_private.is_member(id));
create policy member_read on public.group_invites for select to authenticated using (roleta_private.is_member(group_id));
create policy member_read on public.players for select to authenticated using (roleta_private.is_member(group_id));
create policy member_read on public.sessions for select to authenticated using (roleta_private.is_member(group_id));
create policy member_read on public.matches for select to authenticated using (roleta_private.is_member(group_id));

revoke all on public.groups, public.group_invites, public.players, public.sessions, public.matches
  from public, anon, authenticated;
grant select on public.groups, public.group_invites, public.players, public.sessions, public.matches to authenticated;

-- A mudança da revisão sinaliza qualquer gravação, inclusive o desfazer de uma partida.
alter publication supabase_realtime add table public.groups;

create function roleta_private.lock_group(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not roleta_private.is_member(p_group) then
    raise exception 'GROUP_ACCESS_DENIED' using errcode = '42501';
  end if;
  perform 1 from public.groups where id = p_group for update;
end;
$$;

create function roleta_private.bump_group(p_group uuid) returns void
language sql set search_path = '' as $$
  update public.groups set revision = revision + 1 where id = p_group;
$$;

create function public.claim_invites() returns void
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
  verified_email text;
  invited_group uuid;
begin
  select lower(email) into verified_email from auth.users where id = member_id and email_confirmed_at is not null;
  for invited_group in
    select group_id from public.group_invites where email = verified_email and user_id is null order by group_id
  loop
    perform 1 from public.groups where id = invited_group for update;
    update public.group_invites set user_id = member_id
    where group_id = invited_group and email = verified_email and user_id is null;
    if found then
      perform roleta_private.bump_group(invited_group);
    end if;
  end loop;
end;
$$;

create function public.manage_invite(p_group uuid, p_email text, p_cancel boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform roleta_private.lock_group(p_group);
  if p_cancel then
    delete from public.group_invites where group_id = p_group and email = lower(btrim(p_email)) and user_id is null;
    if not found then
      raise exception 'INVITE_NOT_PENDING' using errcode = '22023';
    end if;
  else
    insert into public.group_invites (group_id, email) values (p_group, lower(btrim(p_email)))
    on conflict (group_id, email) do nothing;
  end if;
  perform roleta_private.bump_group(p_group);
end;
$$;

create function public.group_state(p_group uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'group', to_jsonb(g),
    'players', (select coalesce(jsonb_agg(to_jsonb(p) order by lower(p.name), p.id), '[]')
                from public.players p where p.group_id = g.id),
    'session', (select (to_jsonb(s) - 'undo') || jsonb_build_object('can_undo', s.undo is not null)
                from public.sessions s where s.group_id = g.id and s.phase <> 'ended'),
    'matches', (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc, m.id), '[]')
                from public.matches m where m.group_id = g.id),
    'invites', (select coalesce(jsonb_agg(jsonb_build_object('email', i.email, 'accepted', i.user_id is not null)
                                                   order by i.email), '[]')
                from public.group_invites i where i.group_id = g.id)
  ) from public.groups g where g.id = p_group;
$$;

create function roleta_private.require_preparation(p_group uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.sessions where group_id = p_group and phase <> 'ended') then
    raise exception 'QUEUE_CONFLICT' using errcode = 'P0001';
  end if;
end;
$$;

create function public.edit_lineup(p_group uuid, p_action text, p_player uuid default null, p_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform roleta_private.lock_group(p_group);
  perform roleta_private.require_preparation(p_group);
  case p_action
    when 'add' then
      insert into public.players (group_id, name) values (p_group, btrim(p_name))
      on conflict (group_id, lower(name)) do update set in_lineup = true;
    when 'remove' then
      update public.players set in_lineup = false where group_id = p_group and id = p_player;
    when 'rename' then
      update public.players set name = btrim(p_name) where group_id = p_group and id = p_player and in_lineup;
    else
      raise exception 'INVALID_ACTION' using errcode = '22023';
  end case;
  if not found then
    raise exception 'PLAYER_NOT_FOUND' using errcode = '22023';
  end if;
  perform roleta_private.bump_group(p_group);
end;
$$;

create function public.choose_mode(p_group uuid, p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform roleta_private.lock_group(p_group);
  perform roleta_private.require_preparation(p_group);
  if p_mode is null or p_mode not in ('same', 'reshuffle') then
    raise exception 'INVALID_MODE' using errcode = '22023';
  end if;
  update public.groups set mode = p_mode, revision = revision + 1 where id = p_group;
end;
$$;

-- Uma ordem uniforme entre as permutações permitidas. O último killer só é
-- deslocado quando apareceu na primeira posição, trocando com uma posição aleatória.
create function roleta_private.shuffle(p_players uuid[], p_excluded_first uuid default null)
returns uuid[] language plpgsql volatile set search_path = '' as $$
declare
  shuffled uuid[];
  position integer;
begin
  select array_agg(player order by random()) into shuffled from unnest(p_players) as p(player);
  if shuffled[1] = p_excluded_first then
    position := 2 + floor(random() * (cardinality(shuffled) - 1))::integer;
    shuffled[1] := shuffled[position];
    shuffled[position] := p_excluded_first;
  end if;
  return shuffled;
end;
$$;

create function public.start_session(p_group uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  lineup uuid[];
  original uuid[];
  chosen_mode text;
  session_id uuid;
begin
  perform roleta_private.lock_group(p_group);
  perform roleta_private.require_preparation(p_group);
  select array_agg(id order by id) into lineup from public.players where group_id = p_group and in_lineup;
  if coalesce(cardinality(lineup), 0) < 2 then
    raise exception 'NEED_TWO_PLAYERS' using errcode = '22023';
  end if;
  select mode into chosen_mode from public.groups where id = p_group;
  if chosen_mode is null then
    raise exception 'CHOOSE_MODE' using errcode = '22023';
  end if;
  original := roleta_private.shuffle(lineup);
  insert into public.sessions (group_id, mode, phase, participants, original_order, queue)
  values (p_group, chosen_mode, 'playing', lineup, original, original) returning id into session_id;
  perform roleta_private.bump_group(p_group);
  return session_id;
end;
$$;

create function roleta_private.require_kills(p_kills numeric) returns void
language plpgsql set search_path = '' as $$
begin
  if p_kills is null or p_kills < 0 or p_kills > 4 or p_kills <> trunc(p_kills) then
    raise exception 'INVALID_KILLS' using errcode = '22023';
  end if;
end;
$$;

create function public.queue_action(
  p_group uuid, p_session uuid, p_version integer, p_action text, p_kills numeric default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions%rowtype;
  previous jsonb;
  killer uuid;
  registered_match uuid;
begin
  perform roleta_private.lock_group(p_group);
  select * into s from public.sessions where id = p_session and group_id = p_group for update;
  if not found or s.phase = 'ended' or s.version is distinct from p_version then
    raise exception 'QUEUE_CONFLICT' using errcode = 'P0001';
  end if;

  previous := s.undo;
  s.undo := null;
  case p_action
    when 'end' then
      s.phase := 'ended';
      s.queue := '{}';
    when 'undo' then
      if previous is null then
        raise exception 'UNDO_UNAVAILABLE' using errcode = '22023';
      end if;
      delete from public.matches where id = (previous->>'match_id')::uuid
        and group_id = p_group and session_id = p_session and source = 'queue';
      select phase, round, queue, consecutive_skips, last_played
        into s.phase, s.round, s.queue, s.consecutive_skips, s.last_played
        from jsonb_populate_record(null::public.sessions, previous);
    when 'spin' then
      if s.phase <> 'waiting' then
        raise exception 'SPIN_UNAVAILABLE' using errcode = '22023';
      end if;
      s.queue := roleta_private.shuffle(s.participants, s.last_played);
      s.round := s.round + 1;
      s.phase := 'playing';
    else
      if s.phase <> 'playing' or p_action is null or p_action not in ('record', 'advance', 'skip') then
        raise exception 'INVALID_ACTION' using errcode = '22023';
      end if;
      killer := s.queue[1];
      if p_action = 'record' then
        perform roleta_private.require_kills(p_kills);
        insert into public.matches (group_id, player_id, kills, source, session_id, round)
        values (p_group, killer, p_kills::integer, 'queue', p_session, s.round) returning id into registered_match;
        s.undo := jsonb_build_object('match_id', registered_match, 'phase', s.phase,
          'round', s.round, 'queue', s.queue, 'consecutive_skips', s.consecutive_skips,
          'last_played', s.last_played);
      end if;
      s.queue := s.queue[2:];
      if p_action = 'skip' then
        s.queue := array_append(s.queue, killer);
        s.consecutive_skips := s.consecutive_skips + 1;
      else
        s.last_played := killer;
        s.consecutive_skips := 0;
      end if;
      if cardinality(s.queue) = 0 or s.consecutive_skips = cardinality(s.queue) then
        s.consecutive_skips := 0;
        if s.mode = 'same' then
          s.round := s.round + 1;
          s.queue := s.original_order;
        else
          s.phase := 'waiting';
          s.queue := '{}';
        end if;
      end if;
  end case;

  update public.sessions set phase = s.phase, queue = s.queue, round = s.round,
    consecutive_skips = s.consecutive_skips, last_played = s.last_played, undo = s.undo,
    version = s.version + 1 where id = s.id;
  perform roleta_private.bump_group(p_group);
end;
$$;

create function public.add_old_match(p_group uuid, p_player uuid, p_kills numeric, p_operation uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  existing public.matches%rowtype;
  match_id uuid;
begin
  perform roleta_private.lock_group(p_group);
  perform roleta_private.require_kills(p_kills);
  if p_operation is null then
    raise exception 'OPERATION_REQUIRED' using errcode = '22023';
  end if;
  select * into existing from public.matches where group_id = p_group and operation_id = p_operation;
  if found then
    if existing.player_id is distinct from p_player or existing.kills is distinct from p_kills then
      raise exception 'OPERATION_ALREADY_USED' using errcode = '22023';
    end if;
    return existing.id;
  end if;
  if not exists (select 1 from public.players where group_id = p_group and id = p_player) then
    raise exception 'PLAYER_NOT_FOUND' using errcode = '22023';
  end if;
  insert into public.matches (group_id, player_id, kills, source, operation_id)
  values (p_group, p_player, p_kills::integer, 'manual', p_operation) returning id into match_id;
  perform roleta_private.bump_group(p_group);
  return match_id;
end;
$$;

revoke all on schema roleta_private from public, anon, authenticated;
revoke execute on all functions in schema roleta_private from public, anon, authenticated;
grant usage on schema roleta_private to authenticated;
grant execute on function roleta_private.is_member(uuid) to authenticated;

revoke execute on function public.claim_invites(), public.manage_invite(uuid, text, boolean),
  public.group_state(uuid), public.edit_lineup(uuid, text, uuid, text), public.choose_mode(uuid, text),
  public.start_session(uuid), public.queue_action(uuid, uuid, integer, text, numeric),
  public.add_old_match(uuid, uuid, numeric, uuid) from public, anon, authenticated;
grant execute on function public.claim_invites(), public.manage_invite(uuid, text, boolean),
  public.group_state(uuid), public.edit_lineup(uuid, text, uuid, text), public.choose_mode(uuid, text),
  public.start_session(uuid), public.queue_action(uuid, uuid, integer, text, numeric),
  public.add_old_match(uuid, uuid, numeric, uuid) to authenticated;
