create table public.intelligence_strategy (
 client_id uuid primary key references public.clients(id) on delete cascade,
 context text not null default '' check(char_length(context)<=4000),
 updated_at timestamptz not null default now()
);
alter table public.intelligence_strategy enable row level security;
revoke all on public.intelligence_strategy from public,anon,authenticated;
grant select,insert,update on public.intelligence_strategy to authenticated,service_role;
create policy intelligence_strategy_admin on public.intelligence_strategy for all to authenticated using (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')) with check (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin'));
