lock table public.intelligence_questions in share row exclusive mode;
with ranked as (
 select q.id,row_number() over(partition by q.client_id,lower(btrim(q.prompt)) order by exists(select 1 from public.intelligence_entries e where e.question_id=q.id) desc,q.created_at,q.id) rn
 from public.intelligence_questions q where q.active
)
update public.intelligence_questions q set active=false from ranked r where q.id=r.id and r.rn>1;
create unique index intelligence_questions_active_prompt_unique on public.intelligence_questions(client_id,lower(btrim(prompt))) where active;
create function public.intelligence_insert_generated(p_client uuid,p_rows jsonb) returns integer
language plpgsql security invoker set search_path='' as $$
declare pending integer; added integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_client::text,0));
 select count(*) into pending from public.intelligence_questions q where q.client_id=p_client and q.active and not exists(select 1 from public.intelligence_entries e where e.question_id=q.id);
 insert into public.intelligence_questions(client_id,category,prompt,options)
 select p_client,r.category,r.prompt,r.options from pg_catalog.jsonb_to_recordset(p_rows) as r(category text,prompt text,options text[])
 where not exists(select 1 from public.intelligence_questions q where q.client_id=p_client and lower(btrim(q.prompt))=lower(btrim(r.prompt)))
 limit greatest(0,5-pending)
 on conflict do nothing;
 get diagnostics added = row_count;
 return added;
end $$;
revoke all on function public.intelligence_insert_generated(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.intelligence_insert_generated(uuid,jsonb) to service_role;
