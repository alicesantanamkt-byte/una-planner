create table public.intelligence_ai_analysis (
 entry_id uuid primary key references public.intelligence_entries(id) on delete cascade,
 state text not null default 'pending' check(state in ('pending','processing','ready','error')),
 summary text, insights jsonb not null default '[]', followup text,
 updated_at timestamptz not null default now()
);
create table public.intelligence_ideas (
 id uuid primary key default gen_random_uuid(),
 entry_id uuid not null references public.intelligence_entries(id) on delete cascade,
 stage text not null check(stage in ('UNIR','NUTRIR','AMPLIAR')),
 format text not null, hook text not null, goal text not null,
 status text not null default 'suggested' check(status in ('suggested','approved','discarded','production','published')),
 unique(entry_id,stage)
);
alter table public.intelligence_ai_analysis enable row level security;
alter table public.intelligence_ideas enable row level security;
revoke all on public.intelligence_ai_analysis,public.intelligence_ideas from public,anon,authenticated;
grant select,insert,update on public.intelligence_ai_analysis,public.intelligence_ideas to authenticated,service_role;
create policy intelligence_analysis_admin on public.intelligence_ai_analysis for all to authenticated using (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')) with check (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin'));
create policy intelligence_ideas_admin on public.intelligence_ideas for all to authenticated using (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')) with check (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin'));
create function public.intelligence_claim_analysis(p_entry uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 insert into public.intelligence_ai_analysis(entry_id,state) values(p_entry,'processing')
 on conflict(entry_id) do update set state='processing',updated_at=now()
 where intelligence_ai_analysis.state in ('pending','error') or (intelligence_ai_analysis.state='processing' and intelligence_ai_analysis.updated_at<now()-interval '10 minutes');
 get diagnostics n=row_count; return n=1;
end $$;
revoke all on function public.intelligence_claim_analysis(uuid) from public,anon,authenticated;
grant execute on function public.intelligence_claim_analysis(uuid) to service_role;
