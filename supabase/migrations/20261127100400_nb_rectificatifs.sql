-- Appao : nombre d'avis nouveaux d'une collecte qui sont des rectificatifs (appliqués à une offre
-- existante ou enregistrés par leur seul numéro). Avec lui, la phrase d'arrivée du bilan s'additionne :
-- nouveaux = écartés par mots-clés + rectificatifs + gardés pour le tri par l'IA.

alter table public.collectes add column nb_rectificatifs int not null default 0;

-- Les deux fonctions qui écrivent le bilan le lisent dans `p_bilan` (jsonb) : leur signature ne change pas,
-- `create or replace` les remplace sans créer de surcharge. Absent du bilan, il vaut 0.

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
