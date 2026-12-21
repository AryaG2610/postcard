-- DESTRUCTIVE, ONE-TIME, ALL-USER MIGRATION.
-- Back up public.travel_notebooks and the postcard-photos bucket first.
-- This removes only destination photo metadata; all other notebook fields remain.
-- Do not run this against production without the separate explicit approval.

begin;

update public.travel_notebooks as notebook
set destinations = (
  select coalesce(jsonb_agg(entry.value - 'photos' order by entry.ordinality), '[]'::jsonb)
  from jsonb_array_elements(notebook.destinations) with ordinality as entry(value, ordinality)
)
where exists (
  select 1
  from jsonb_array_elements(notebook.destinations) as entry(value)
  where entry.value ? 'photos'
);

drop policy if exists "Users can read their own postcard photos" on storage.objects;
drop policy if exists "Users can upload their own postcard photos" on storage.objects;
drop policy if exists "Users can update their own postcard photos" on storage.objects;
drop policy if exists "Users can delete their own postcard photos" on storage.objects;

commit;

-- After reviewing the affected row count and taking the backup, empty and delete
-- the private `postcard-photos` bucket from Supabase Dashboard > Storage.
-- Use the Storage API/dashboard rather than deleting rows from storage.objects
-- directly so Supabase removes the underlying object bytes correctly.
