alter table public.content_items add column if not exists production_state text not null default 'pending' check (production_state in ('pending','recorded','archived'));
