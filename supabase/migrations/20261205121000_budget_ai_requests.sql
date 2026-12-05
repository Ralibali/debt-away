create table public.ai_usage_budgets (
  scope text primary key,
  day date not null,
  calls integer not null check(calls>=0)
);
alter table public.ai_usage_budgets enable row level security;
revoke all on public.ai_usage_budgets from public, anon, authenticated;
grant all on public.ai_usage_budgets to service_role;

create function public.reserve_ai_request(p_user uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  user_scope text := 'user/' || p_user::text;
  total_count integer;
  user_count integer;
begin
  if p_user is null then return false; end if;
  insert into public.ai_usage_budgets values('global',today,0) on conflict do nothing;
  select case when day=today then calls else 0 end into total_count from public.ai_usage_budgets where scope='global' for update;
  if total_count>=200 then return false; end if;
  insert into public.ai_usage_budgets values(user_scope,today,0) on conflict do nothing;
  select case when day=today then calls else 0 end into user_count from public.ai_usage_budgets where scope=user_scope for update;
  if user_count>=20 then return false; end if;
  update public.ai_usage_budgets set calls=total_count+1, day=today where scope='global';
  update public.ai_usage_budgets set calls=user_count+1, day=today where scope=user_scope;
  -- Keep only counters relevant to the current day.
  delete from public.ai_usage_budgets where day<today;
  return true;
end $$;
revoke all on function public.reserve_ai_request(uuid) from public,anon,authenticated;
grant execute on function public.reserve_ai_request(uuid) to service_role;
