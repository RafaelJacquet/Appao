-- Appao : consommation de l'IA et coût en dollars de chaque collecte.
-- Le circuit cumule les jetons des appels réussis à l'IA pendant la collecte (tri des offres, reclassement des
-- rectificatifs) et calcule le coût au tarif du modèle qui a répondu (table des tarifs : src/lib/ia/tarifs.ts).
-- `cout_usd` nul : collecte antérieure à la mesure, ou coût inconnu (un modèle absent de la table a répondu).
-- Les collectes existantes gardent 0 appel et un coût nul : l'écran les affiche « Non mesuré ».

alter table public.collectes
  add column ia_appels int not null default 0,
  add column ia_jetons_entree bigint not null default 0,
  add column ia_jetons_sortie bigint not null default 0,
  add column ia_jetons_cache_lus bigint not null default 0,
  add column ia_jetons_cache_ecrits bigint not null default 0,
  add column cout_usd numeric(10,4);

comment on column public.collectes.ia_jetons_entree is 'Jetons d''entrée non mis en cache, appels réussis à l''IA pendant la collecte.';
comment on column public.collectes.cout_usd is 'Coût de l''IA pendant la collecte, en dollars ; nul = non mesuré ou inconnu.';

-- Les deux fonctions qui écrivent le bilan le lisent dans `p_bilan` (jsonb) : leur signature ne change pas,
-- `create or replace` les remplace sans créer de surcharge. Absents du bilan, les jetons valent 0 et le coût est nul.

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
