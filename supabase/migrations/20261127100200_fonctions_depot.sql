-- Appao : fonctions du dépôt (opérations atomiques du circuit) et battement de vie des collectes.
-- Toutes réservées à la clé de service, comme `vider_offres`.

-- Verrou de collecte : périmé après 30 minutes sans activité. Posée à l'ouverture,
-- rafraîchie par chaque mise à jour de la progression.
alter table public.collectes add column derniere_activite timestamptz not null default now();

-- Enregistre le bilan d'une collecte en cours et rafraîchit sa dernière activité.
-- Sans effet si la collecte n'est plus en cours (verrou déjà libéré).
create function public.maj_progression_collecte(p_id bigint, p_bilan jsonb)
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
      derniere_activite = now()
  where id = p_id and statut = 'en_cours';
$$;

-- Ferme une collecte en cours : « terminee », ou « echouee » si une erreur est donnée.
-- Sans effet si la collecte n'est plus en cours.
create function public.fermer_collecte(p_id bigint, p_bilan jsonb, p_erreur text default null)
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
      erreur = p_erreur
  where id = p_id and statut = 'en_cours';
$$;

-- Passe en « echouee » les collectes en cours sans activité depuis `p_avant` ; renvoie leur nombre.
create function public.liberer_verrous_perimes(p_avant timestamptz)
returns int
language sql
volatile
security definer
set search_path = ''
as $$
  with liberees as (
    update public.collectes
    set statut = 'echouee',
        fin = now(),
        erreur = 'Collecte interrompue : verrou libéré après 30 minutes sans activité.'
    where statut = 'en_cours' and derniere_activite < p_avant
    returning id
  )
  select count(*)::int from liberees;
$$;

-- Numéros présents dans `offres` ou `offres_ecartees`. Appelée par POST (pas de limite de longueur
-- d'URL) et renvoyée en un seul tableau (pas de plafond de lignes de l'API).
create function public.idweb_connus(p_idwebs text[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(k.idweb), '{}')
  from (
    select o.idweb from public.offres o where o.idweb = any (p_idwebs)
    union
    select e.idweb from public.offres_ecartees e where e.idweb = any (p_idwebs)
  ) k;
$$;

-- Écarte une offre : insère l'écart et supprime l'offre du même numéro, dans la même transaction.
-- Avec `p_statut_attendu`, n'agit que si l'offre existe encore avec ce statut et renvoie false sinon
-- (rien n'est écrit). Lève une erreur si le numéro est déjà écarté (clé primaire).
create function public.ecarter_offre(
  p_idweb text,
  p_motif public.motif_ecart,
  p_client text default null,
  p_raison text default null,
  p_regle_id bigint default null,
  p_confiance int default null,
  p_decide_par uuid default null,
  p_statut_attendu public.statut_offre default null
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_statut_attendu is not null then
    -- La suppression conditionnelle verrouille la ligne : deux appels simultanés, un seul réussit.
    delete from public.offres where idweb = p_idweb and statut = p_statut_attendu;
    if not found then
      return false;
    end if;
  else
    delete from public.offres where idweb = p_idweb;
  end if;

  insert into public.offres_ecartees (idweb, motif, client, raison, regle_id, confiance, decide_par, ecarte_le)
  values (p_idweb, p_motif, p_client, p_raison, p_regle_id, p_confiance, p_decide_par, now());
  return true;
end;
$$;

-- Reprise d'une offre écartée, en une transaction. N'agit que si l'écart présent est exactement
-- celui qui a été lu (chaque colonne comparée par IS NOT DISTINCT FROM, horodatage compris) et
-- qu'aucune offre de ce numéro n'existe. Supprime alors l'écart, insère l'offre `p_offre`
-- (ligne de `offres` en JSON), marque contestées la règle de l'écart et, pour un NO-GO, les règles
-- tirées de ce numéro. Renvoie { ecart, regles } (ids croissants), ou null sans rien écrire.
create function public.reprendre_ecart(
  p_offre jsonb,
  p_motif public.motif_ecart,
  p_client text,
  p_raison text,
  p_regle_id bigint,
  p_confiance int,
  p_decide_par uuid,
  p_ecarte_le timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_idweb text := p_offre->>'idweb';
  v_ecart public.offres_ecartees;
  v_regles jsonb;
begin
  begin
    delete from public.offres_ecartees e
    where e.idweb = v_idweb
      and e.motif is not distinct from p_motif
      and e.client is not distinct from p_client
      and e.raison is not distinct from p_raison
      and e.regle_id is not distinct from p_regle_id
      and e.confiance is not distinct from p_confiance
      and e.decide_par is not distinct from p_decide_par
      and e.ecarte_le is not distinct from p_ecarte_le
    returning e.* into v_ecart;
    if not found then
      return null;
    end if;

    -- Refusée (clé primaire) si une offre de ce numéro existe : le bloc entier est alors annulé.
    insert into public.offres (
      idweb, objet, client, date_parution, date_limite, url_avis, avis, texte_avis, mots_trouves,
      statut, classement, resume, infos_cles, argumentaire, confiance, avis_ia_defavorable,
      modifiee, reprise, decide_par, decide_le, cree_le, maj_le
    )
    select
      r.idweb, r.objet, r.client, r.date_parution, r.date_limite, r.url_avis, r.avis, r.texte_avis,
      coalesce(r.mots_trouves, '{}'), r.statut, r.classement, r.resume, r.infos_cles, r.argumentaire,
      r.confiance, r.avis_ia_defavorable, coalesce(r.modifiee, false), coalesce(r.reprise, false),
      r.decide_par, r.decide_le, now(), now()
    from jsonb_populate_record(null::public.offres, p_offre) r;

    with marquees as (
      update public.regles_apprises
      set contestee = true
      where id = v_ecart.regle_id
         or (v_ecart.motif = 'no_go' and origine_idweb = v_idweb)
      returning id
    )
    select coalesce(jsonb_agg(id order by id), '[]'::jsonb) into v_regles from marquees;
  exception
    when unique_violation then
      return null;
  end;

  return jsonb_build_object('ecart', to_jsonb(v_ecart), 'regles', v_regles);
end;
$$;

-- Décisions récentes pour la fiche contexte : offres retenues (par `decide_le`) et écarts NO-GO
-- (par `ecarte_le`), les plus récentes d'abord, départagées par numéro décroissant.
create function public.decisions_recentes(p_limite int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(d.decision order by d.le desc, d.idweb collate "C" desc), '[]'::jsonb)
  from (
    select u.le, u.idweb, u.decision
    from (
      select o.decide_le as le, o.idweb,
             jsonb_build_object('sens', 'go', 'objet', o.objet, 'client', o.client, 'classement', o.classement) as decision
      from public.offres o
      where o.statut = 'retenue' and o.decide_le is not null and o.classement is not null
      union all
      select e.ecarte_le, e.idweb,
             jsonb_build_object('sens', 'no_go', 'client', e.client, 'raison', coalesce(e.raison, ''))
      from public.offres_ecartees e
      where e.motif = 'no_go' and e.ecarte_le is not null
    ) u
    order by u.le desc, u.idweb collate "C" desc
    limit p_limite
  ) d;
$$;

revoke execute on function public.maj_progression_collecte(bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.fermer_collecte(bigint, jsonb, text) from public, anon, authenticated;
revoke execute on function public.liberer_verrous_perimes(timestamptz) from public, anon, authenticated;
revoke execute on function public.idweb_connus(text[]) from public, anon, authenticated;
revoke execute on function public.ecarter_offre(text, public.motif_ecart, text, text, bigint, int, uuid, public.statut_offre) from public, anon, authenticated;
revoke execute on function public.reprendre_ecart(jsonb, public.motif_ecart, text, text, bigint, int, uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.decisions_recentes(int) from public, anon, authenticated;

grant execute on function public.maj_progression_collecte(bigint, jsonb) to service_role;
grant execute on function public.fermer_collecte(bigint, jsonb, text) to service_role;
grant execute on function public.liberer_verrous_perimes(timestamptz) to service_role;
grant execute on function public.idweb_connus(text[]) to service_role;
grant execute on function public.ecarter_offre(text, public.motif_ecart, text, text, bigint, int, uuid, public.statut_offre) to service_role;
grant execute on function public.reprendre_ecart(jsonb, public.motif_ecart, text, text, bigint, int, uuid, timestamptz) to service_role;
grant execute on function public.decisions_recentes(int) to service_role;
