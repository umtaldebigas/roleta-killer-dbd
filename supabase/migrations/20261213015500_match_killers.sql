create domain roleta_private.killer_id as text
  constraint valid_killer_id check (value in (
    'animatronic', 'artist', 'blight', 'cannibal', 'cenobite', 'clown',
    'dark-lord', 'deathslinger', 'demogorgon', 'doctor', 'dredge', 'executioner',
    'first', 'ghost-face', 'ghoul', 'good-guy', 'hag', 'hillbilly',
    'houndmaster', 'huntress', 'judgment', 'knight', 'krasue', 'legion',
    'lich', 'mastermind', 'nemesis', 'nightmare', 'nurse', 'oni',
    'onryo', 'pig', 'plague', 'shape', 'singularity', 'skull-merchant',
    'slasher', 'spirit', 'terrifier', 'trapper', 'trickster', 'twins',
    'unknown', 'wraith', 'xenomorph'
  ));

alter table public.sessions add column killer_id roleta_private.killer_id;
alter table public.matches add column killer_id roleta_private.killer_id;

drop function public.queue_action(uuid, uuid, integer, text, numeric);
drop function public.add_old_match(uuid, uuid, numeric, uuid);

create function public.queue_action(
  p_group uuid, p_session uuid, p_version integer, p_action text, p_kills numeric default null,
  p_killer_id text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions%rowtype;
  previous jsonb;
  killer uuid;
  registered_match uuid;
  played_killer roleta_private.killer_id;
begin
  perform roleta_private.lock_group(p_group);
  select * into s from public.sessions where id = p_session and group_id = p_group for update;
  if not found or s.phase = 'ended' or s.version is distinct from p_version then
    raise exception 'QUEUE_CONFLICT' using errcode = 'P0001';
  end if;

  if p_action = 'set_killer' then
    if s.phase <> 'playing' then
      raise exception 'INVALID_ACTION' using errcode = '22023';
    end if;
    if s.killer_id is distinct from p_killer_id then
      update public.sessions set killer_id = p_killer_id, version = s.version + 1 where id = s.id;
      perform roleta_private.bump_group(p_group);
    end if;
    return;
  end if;

  previous := s.undo;
  s.undo := null;
  played_killer := s.killer_id;
  s.killer_id := null;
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
      select phase, round, queue, consecutive_skips, last_played, killer_id
        into s.phase, s.round, s.queue, s.consecutive_skips, s.last_played, s.killer_id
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
        insert into public.matches (group_id, player_id, kills, source, session_id, round, killer_id)
        values (p_group, killer, p_kills::integer, 'queue', p_session, s.round, played_killer) returning id into registered_match;
        s.undo := jsonb_build_object('match_id', registered_match, 'phase', s.phase,
          'round', s.round, 'queue', s.queue, 'consecutive_skips', s.consecutive_skips,
          'last_played', s.last_played, 'killer_id', played_killer);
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
    killer_id = s.killer_id, version = s.version + 1 where id = s.id;
  perform roleta_private.bump_group(p_group);
end;
$$;

create function public.add_old_match(p_group uuid, p_player uuid, p_kills numeric, p_operation uuid, p_killer_id text default null)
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
    if existing.player_id is distinct from p_player or existing.kills is distinct from p_kills
      or existing.killer_id is distinct from p_killer_id then
      raise exception 'OPERATION_ALREADY_USED' using errcode = '22023';
    end if;
    return existing.id;
  end if;
  if not exists (select 1 from public.players where group_id = p_group and id = p_player) then
    raise exception 'PLAYER_NOT_FOUND' using errcode = '22023';
  end if;
  insert into public.matches (group_id, player_id, kills, source, operation_id, killer_id)
  values (p_group, p_player, p_kills::integer, 'manual', p_operation, p_killer_id) returning id into match_id;
  perform roleta_private.bump_group(p_group);
  return match_id;
end;
$$;

revoke execute on function public.queue_action(uuid, uuid, integer, text, numeric, text),
  public.add_old_match(uuid, uuid, numeric, uuid, text) from public, anon, authenticated;
grant execute on function public.queue_action(uuid, uuid, integer, text, numeric, text),
  public.add_old_match(uuid, uuid, numeric, uuid, text) to authenticated;
