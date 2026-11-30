-- Appao : remarque de fin d'une collecte réussie (clé d'API absente, offres non reclassées…),
-- conservée en base pour l'écran « Collecte » et son historique.

alter table public.collectes add column avertissement text;

-- `fermer_collecte` reçoit en plus la remarque de fin. L'ancienne signature est retirée :
-- deux versions avec paramètres facultatifs rendraient l'appel ambigu.
drop function public.fermer_collecte(bigint, jsonb, text);

-- Ferme une collecte en cours : « terminee », ou « echouee » si une erreur est donnée.
-- Sans effet si la collecte n'est plus en cours.
create function public.fermer_collecte(p_id bigint, p_bilan jsonb, p_erreur text default null, p_avertissement text default null)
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
      fin = now(),
      statut = case when p_erreur is null then 'terminee' else 'echouee' end::public.statut_collecte,
      erreur = p_erreur,
      avertissement = p_avertissement
  where id = p_id and statut = 'en_cours';
$$;

revoke execute on function public.fermer_collecte(bigint, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.fermer_collecte(bigint, jsonb, text, text) to service_role;
