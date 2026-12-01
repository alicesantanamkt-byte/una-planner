create table public.intelligence_questions (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.clients(id) on delete cascade,
 category text not null, prompt text not null check(char_length(prompt) between 1 and 1000),
 options text[] not null default '{}', active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(id,client_id)
);
create table public.intelligence_entries (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.clients(id) on delete cascade,
 question_id uuid, category text not null,
 answer text not null check(char_length(answer) between 1 and 4000),
 observation text check(char_length(observation)<=4000),
 created_at timestamptz not null default now(),
 foreign key(question_id,client_id) references public.intelligence_questions(id,client_id) on delete cascade,
 unique(question_id,client_id)
);
create table public.intelligence_reviews (
 entry_id uuid primary key references public.intelligence_entries(id) on delete cascade,
 notes text not null default '', status text not null default 'new' check(status in ('new','reviewed','idea','published')),
 updated_at timestamptz not null default now()
);
alter table public.intelligence_questions enable row level security;
alter table public.intelligence_entries enable row level security;
alter table public.intelligence_reviews enable row level security;
revoke all on public.intelligence_questions,public.intelligence_entries,public.intelligence_reviews from anon,authenticated;
grant select,insert,update on public.intelligence_questions to authenticated;
grant select,insert on public.intelligence_entries to authenticated;
grant select,insert,update on public.intelligence_reviews to authenticated;
create policy intelligence_questions_admin on public.intelligence_questions for all to authenticated using (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')) with check (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin'));
create policy intelligence_questions_client on public.intelligence_questions for select to authenticated using (exists(select 1 from public.clients where id=client_id and user_id=(select auth.uid())));
create policy intelligence_entries_admin on public.intelligence_entries for select to authenticated using (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin'));
create policy intelligence_entries_client_read on public.intelligence_entries for select to authenticated using (exists(select 1 from public.clients where id=client_id and user_id=(select auth.uid())));
create policy intelligence_entries_client_write on public.intelligence_entries for insert to authenticated with check (
 exists(select 1 from public.clients where id=client_id and user_id=(select auth.uid()))
 and (question_id is null or exists(select 1 from public.intelligence_questions q where q.id=question_id and q.client_id=intelligence_entries.client_id and q.active and q.category=intelligence_entries.category and (cardinality(q.options)=0 or intelligence_entries.answer=any(q.options))))
);
create policy intelligence_reviews_admin on public.intelligence_reviews for all to authenticated using (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')) with check (exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin'));
create index intelligence_questions_client_idx on public.intelligence_questions(client_id,created_at desc);
create index intelligence_entries_client_idx on public.intelligence_entries(client_id,created_at desc);
