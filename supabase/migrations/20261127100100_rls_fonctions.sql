-- Appao : droits d'accès (RLS) et fonctions de vidage.
-- Lecture seule pour les comptes connectés et actifs ; aucune politique d'écriture :
-- toutes les écritures passent par la clé de service (qui contourne la RLS).

alter table public.profils enable row level security;
alter table public.mots_cles enable row level security;
alter table public.fiche_socle enable row level security;
alter table public.regles_apprises enable row level security;
alter table public.offres enable row level security;
alter table public.offres_ecartees enable row level security;
alter table public.collectes enable row level security;

-- Profils : chacun lit sa propre ligne, et seulement elle.
create policy "lecture de son propre profil" on public.profils
  for select to authenticated
  using (id = (select auth.uid()));

-- Autres tables : lecture pour tout compte connecté dont le profil est actif.
create policy "lecture par les comptes actifs" on public.mots_cles
  for select to authenticated
  using (exists (select 1 from public.profils where id = (select auth.uid()) and actif));

create policy "lecture par les comptes actifs" on public.fiche_socle
  for select to authenticated
  using (exists (select 1 from public.profils where id = (select auth.uid()) and actif));

create policy "lecture par les comptes actifs" on public.regles_apprises
  for select to authenticated
  using (exists (select 1 from public.profils where id = (select auth.uid()) and actif));

create policy "lecture par les comptes actifs" on public.offres
  for select to authenticated
  using (exists (select 1 from public.profils where id = (select auth.uid()) and actif));

create policy "lecture par les comptes actifs" on public.offres_ecartees
  for select to authenticated
  using (exists (select 1 from public.profils where id = (select auth.uid()) and actif));

create policy "lecture par les comptes actifs" on public.collectes
  for select to authenticated
  using (exists (select 1 from public.profils where id = (select auth.uid()) and actif));

-- Comptes des quatre tables que vide `vider_offres`.
create function public.compter_avant_vidage()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'offres', (select count(*) from public.offres)::int,
    'ecartees', (select count(*) from public.offres_ecartees)::int,
    'regles', (select count(*) from public.regles_apprises)::int,
    'collectes', (select count(*) from public.collectes)::int
  );
$$;

-- Vide offres, écartées, règles apprises et collectes (comptes, mots-clés et socle conservés).
-- Refuse (`collecte_en_cours`) si une collecte tourne. Renvoie les comptes d'avant le vidage.
create function public.vider_offres()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  comptes jsonb;
begin
  -- Empêche une collecte de démarrer entre la vérification et le vidage.
  lock table public.collectes in exclusive mode;

  if exists (select 1 from public.collectes where statut = 'en_cours') then
    raise exception 'collecte_en_cours'
      using hint = 'Attendre la fin de la collecte avant de vider les offres.';
  end if;

  comptes := public.compter_avant_vidage();

  delete from public.offres where true;
  delete from public.offres_ecartees where true;
  delete from public.regles_apprises where true;
  delete from public.collectes where true;

  return comptes;
end;
$$;

revoke execute on function public.compter_avant_vidage() from public, anon, authenticated;
revoke execute on function public.vider_offres() from public, anon, authenticated;
grant execute on function public.compter_avant_vidage() to service_role;
grant execute on function public.vider_offres() to service_role;
