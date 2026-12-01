alter table public.intelligence_strategy add column if not exists profile jsonb not null default '{}'::jsonb;
alter table public.intelligence_strategy add column if not exists monthly jsonb not null default '{}'::jsonb;
