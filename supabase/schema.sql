create table if not exists public.travel_notebooks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  destinations jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  constraint travel_notebooks_destinations_is_array
    check (jsonb_typeof(destinations) = 'array')
);

alter table public.travel_notebooks enable row level security;

drop policy if exists "Users can read their own notebook" on public.travel_notebooks;
create policy "Users can read their own notebook"
  on public.travel_notebooks for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own notebook" on public.travel_notebooks;
create policy "Users can create their own notebook"
  on public.travel_notebooks for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own notebook" on public.travel_notebooks;
create policy "Users can update their own notebook"
  on public.travel_notebooks for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.touch_travel_notebook_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

drop trigger if exists touch_travel_notebook_updated_at on public.travel_notebooks;
create trigger touch_travel_notebook_updated_at
  before update on public.travel_notebooks
  for each row execute function public.touch_travel_notebook_updated_at();

do $$
begin
  alter publication supabase_realtime add table public.travel_notebooks;
exception
  when duplicate_object then null;
end;
$$;

revoke all on public.travel_notebooks from anon;
grant select, insert, update on public.travel_notebooks to authenticated;
