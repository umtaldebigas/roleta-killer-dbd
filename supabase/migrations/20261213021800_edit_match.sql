create table roleta_private.manual_match_originals (
  match_id uuid primary key references public.matches(id) on delete cascade,
  kills integer not null,
  killer_id roleta_private.killer_id
);

revoke all on roleta_private.manual_match_originals from public, anon, authenticated;

create function public.edit_match(
  p_group uuid, p_match uuid, p_kills numeric, p_killer_id text,
  p_previous_kills integer, p_previous_killer_id text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  existing public.matches%rowtype;
begin
  perform roleta_private.lock_group(p_group);
  perform roleta_private.require_kills(p_kills);

  select * into existing from public.matches where group_id = p_group and id = p_match;
  if not found then
    raise exception 'MATCH_NOT_FOUND' using errcode = '22023';
  end if;
  if existing.kills = p_kills and existing.killer_id is not distinct from p_killer_id then
    return;
  end if;
  if existing.kills is distinct from p_previous_kills or existing.killer_id is distinct from p_previous_killer_id then
    raise exception 'MATCH_CONFLICT' using errcode = 'P0001';
  end if;

  -- Preserve the original payload so retries of add_old_match still resolve to this match.
  if existing.source = 'manual' then
    insert into roleta_private.manual_match_originals (match_id, kills, killer_id)
    values (existing.id, existing.kills, existing.killer_id) on conflict (match_id) do nothing;
  end if;

  update public.matches set kills = p_kills::integer, killer_id = p_killer_id
    where group_id = p_group and id = p_match;
  perform roleta_private.bump_group(p_group);
end;
$$;

create or replace function public.add_old_match(
  p_group uuid, p_player uuid, p_kills numeric, p_operation uuid, p_killer_id text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  existing record;
  match_id uuid;
begin
  perform roleta_private.lock_group(p_group);
  perform roleta_private.require_kills(p_kills);
  if p_operation is null then
    raise exception 'OPERATION_REQUIRED' using errcode = '22023';
  end if;
  select m.id, m.player_id, coalesce(o.kills, m.kills) as kills,
    case when o.match_id is null then m.killer_id else o.killer_id end as killer_id
    into existing
    from public.matches m left join roleta_private.manual_match_originals o on o.match_id = m.id
    where m.group_id = p_group and m.operation_id = p_operation;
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

revoke execute on function public.edit_match(uuid, uuid, numeric, text, integer, text) from public, anon, authenticated;
grant execute on function public.edit_match(uuid, uuid, numeric, text, integer, text) to authenticated;
