-- Appao : schéma de la base (tables, types, contraintes, index).
-- Les noms de tables et de colonnes sont un contrat pour le reste de l'application.

create type public.role_appao as enum ('administrateur', 'validateur', 'lecteur');
create type public.statut_offre as enum ('en_attente_tri', 'a_decider', 'retenue');
create type public.classement_offre as enum ('peut_faire', 'peut_apprendre');
create type public.motif_ecart as enum ('mots_cles', 'ia', 'no_go', 'date_depassee', 'rectificatif_orphelin');
create type public.declencheur_collecte as enum ('auto', 'manuel');
create type public.statut_collecte as enum ('en_cours', 'terminee', 'echouee');

-- Comptes de l'application (un par utilisateur Supabase Auth).
create table public.profils (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  nom text not null,
  role public.role_appao not null default 'lecteur',
  actif boolean not null default true,
  cree_le timestamptz default now()
);

-- Banque de mots-clés du pré-filtrage.
create table public.mots_cles (
  id bigint generated always as identity primary key,
  mot text not null,
  mot_normalise text not null unique,
  actif boolean not null default true,
  cree_le timestamptz default now()
);

-- Fiche socle de FrenchFlair (une seule ligne).
create table public.fiche_socle (
  id int primary key check (id = 1),
  contenu text not null,
  provisoire boolean not null default true,
  modifie_par uuid,
  modifie_le timestamptz
);

-- Règles apprises des décisions des validateurs.
create table public.regles_apprises (
  id bigint generated always as identity primary key,
  texte text not null,
  active boolean not null default true,
  contestee boolean not null default false,
  origine_idweb text,
  origine_client text,
  origine_phrase text,
  cree_par uuid,
  cree_le timestamptz default now()
);

-- Offres conservées (à trier, à décider ou retenues).
create table public.offres (
  idweb text primary key,
  objet text not null,
  client text,
  date_parution date,
  date_limite timestamptz,
  url_avis text,
  avis jsonb not null,
  texte_avis text not null,
  mots_trouves text[] not null default '{}',
  statut public.statut_offre not null,
  classement public.classement_offre,
  resume text,
  infos_cles jsonb,
  argumentaire text,
  confiance int check (confiance between 0 and 100),
  avis_ia_defavorable text,
  modifiee boolean not null default false,
  reprise boolean not null default false,
  decide_par uuid,
  decide_le timestamptz,
  cree_le timestamptz default now(),
  maj_le timestamptz default now()
);

create index offres_statut_date_limite_idx on public.offres (statut, date_limite);

-- Offres écartées : conservation minimale (jamais l'avis complet).
create table public.offres_ecartees (
  idweb text primary key,
  motif public.motif_ecart not null,
  client text,
  raison text,
  regle_id bigint references public.regles_apprises (id) on delete set null,
  confiance int,
  decide_par uuid,
  ecarte_le timestamptz default now(),
  -- Une offre écartée par mots-clés ne laisse que son idweb.
  constraint offres_ecartees_mots_cles_minimal check (
    motif <> 'mots_cles' or (client is null and raison is null and regle_id is null)
  )
);

create index offres_ecartees_motif_ecarte_le_idx on public.offres_ecartees (motif, ecarte_le desc);

-- Historique des collectes.
create table public.collectes (
  id bigint generated always as identity primary key,
  declencheur public.declencheur_collecte not null,
  lance_par uuid,
  debut timestamptz default now(),
  fin timestamptz,
  statut public.statut_collecte not null default 'en_cours',
  nb_recus int default 0,
  nb_nouveaux int default 0,
  nb_ecartes_mots int default 0,
  nb_ecartes_ia int default 0,
  nb_retenus int default 0,
  nb_en_attente int default 0,
  erreur text
);

-- Une seule collecte en cours à la fois.
create unique index collectes_une_seule_en_cours on public.collectes ((true)) where statut = 'en_cours';
