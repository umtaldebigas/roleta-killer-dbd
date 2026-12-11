alter table public.groups add column shared boolean not null default false;
create unique index one_shared_roulette on public.groups (shared) where shared;

do $$
declare
  group_count integer;
begin
  select count(*) into group_count from public.groups;
  if group_count = 0 then
    insert into public.groups (name, shared) values ('Roleta de Killer', true);
  elsif group_count = 1 then
    update public.groups set shared = true;
  else
    raise exception 'Escolha explicitamente qual roleta deve ser compartilhada antes de aplicar esta migração.';
  end if;
end;
$$;

create or replace function roleta_private.is_member(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.groups where id = p_group and shared
  ) and exists (
    select 1 from auth.users
    where id = auth.uid() and email is not null and email_confirmed_at is not null
  );
$$;

-- Preserve previous invite records for administrators only.
drop policy member_read on public.group_invites;
revoke all on public.group_invites from public, anon, authenticated;
revoke execute on function public.manage_invite(uuid, text, boolean)
  from public, anon, authenticated;

-- Older deployed clients can continue opening the app during rollout.
create or replace function public.claim_invites() returns void
language plpgsql security definer set search_path = '' as $$
begin
  return;
end;
$$;

create or replace function public.group_state(p_group uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'group', to_jsonb(g),
    'players', (select coalesce(jsonb_agg(to_jsonb(p) order by lower(p.name), p.id), '[]')
                from public.players p where p.group_id = g.id),
    'session', (select (to_jsonb(s) - 'undo') || jsonb_build_object('can_undo', s.undo is not null)
                from public.sessions s where s.group_id = g.id and s.phase <> 'ended'),
    'matches', (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc, m.id), '[]')
                from public.matches m where m.group_id = g.id),
    'invites', '[]'::jsonb
  ) from public.groups g where g.id = p_group;
$$;
