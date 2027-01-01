-- À exécuter dans le SQL Editor de votre projet Supabase.
create table if not exists public.maison_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  version integer not null default 0 check (version >= 0)
);
alter table public.maison_profiles enable row level security;
revoke all on public.maison_profiles from anon, authenticated;
grant select, insert, update on public.maison_profiles to authenticated;
create policy "Lire son profil" on public.maison_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Créer son profil" on public.maison_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Modifier son profil" on public.maison_profiles
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
