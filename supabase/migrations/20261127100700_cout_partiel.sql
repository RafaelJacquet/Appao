-- Appao : coût partiel d'une collecte. Quand une tentative de l'IA (repli côté serveur compris) vient d'un modèle
-- absent de la table des tarifs, ou n'a pas de consommation lisible, le coût reste enregistré mais n'est qu'un
-- minimum : `cout_partiel` le dit, et l'écran affiche « au moins … ». Les collectes existantes restent à false.

alter table public.collectes add column cout_partiel boolean not null default false;

comment on column public.collectes.cout_partiel is 'Vrai si une partie de la consommation de l''IA n''a pas pu être chiffrée : cout_usd est un minimum.';

-- Les deux fonctions qui écrivent le bilan le lisent dans `p_bilan` (jsonb) : leur signature ne change pas,
-- `create or replace` les remplace sans créer de surcharge. Absent du bilan, `cout_partiel` vaut false.

create or replace function public.maj_progression_collecte(p_id bigint, p_bilan jsonb)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.collectes
  set nb_recus = (p_bilan->>'nb_recus')::int,
      nb_nouveaux = (p_bilan->>'nb_nouveaux')::int,
      nb_ecartes_mots = (p_bilan->>'nb_ecartes_mots')::int,
      nb_ecartes_ia = (p_bilan->>'nb_ecartes_ia')::int,
      nb_retenus = (p_bilan->>'nb_retenus')::int,
      nb_en_attente = (p_bilan->>'nb_en_attente')::int,
      nb_rectificatifs = coalesce((p_bilan->>'nb_rectificatifs')::int, 0),
      ia_appels = coalesce((p_bilan->>'ia_appels')::int, 0),
      ia_jetons_entree = coalesce((p_bilan->>'ia_jetons_entree')::bigint, 0),
      ia_jetons_sortie = coalesce((p_bilan->>'ia_jetons_sortie')::bigint, 0),
      ia_jetons_cache_lus = coalesce((p_bilan->>'ia_jetons_cache_lus')::bigint, 0),
      ia_jetons_cache_ecrits = coalesce((p_bilan->>'ia_jetons_cache_ecrits')::bigint, 0),
      cout_usd = (p_bilan->>'cout_usd')::numeric(10,4),
      cout_partiel = coalesce((p_bilan->>'cout_partiel')::boolean, false),
      derniere_activite = now()
  where id = p_id and statut = 'en_cours';
$$;

create or replace function public.fermer_collecte(p_id bigint, p_bilan jsonb, p_erreur text default null, p_avertissement text default null)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.collectes
  set nb_recus = (p_bilan->>'nb_recus')::int,
      nb_nouveaux = (p_bilan->>'nb_nouveaux')::int,
      nb_ecartes_mots = (p_bilan->>'nb_ecartes_mots')::int,
      nb_ecartes_ia = (p_bilan->>'nb_ecartes_ia')::int,
      nb_retenus = (p_bilan->>'nb_retenus')::int,
      nb_en_attente = (p_bilan->>'nb_en_attente')::int,
      nb_rectificatifs = coalesce((p_bilan->>'nb_rectificatifs')::int, 0),
      ia_appels = coalesce((p_bilan->>'ia_appels')::int, 0),
      ia_jetons_entree = coalesce((p_bilan->>'ia_jetons_entree')::bigint, 0),
      ia_jetons_sortie = coalesce((p_bilan->>'ia_jetons_sortie')::bigint, 0),
      ia_jetons_cache_lus = coalesce((p_bilan->>'ia_jetons_cache_lus')::bigint, 0),
      ia_jetons_cache_ecrits = coalesce((p_bilan->>'ia_jetons_cache_ecrits')::bigint, 0),
      cout_usd = (p_bilan->>'cout_usd')::numeric(10,4),
      cout_partiel = coalesce((p_bilan->>'cout_partiel')::boolean, false),
      fin = now(),
      statut = case when p_erreur is null then 'terminee' else 'echouee' end::public.statut_collecte,
      erreur = p_erreur,
      avertissement = p_avertissement
  where id = p_id and statut = 'en_cours';
$$;

-- Droits réaffirmés (inchangés : réservées à la clé de service).
revoke execute on function public.maj_progression_collecte(bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.fermer_collecte(bigint, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.maj_progression_collecte(bigint, jsonb) to service_role;
grant execute on function public.fermer_collecte(bigint, jsonb, text, text) to service_role;
