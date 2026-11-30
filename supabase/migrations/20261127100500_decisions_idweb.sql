-- Décisions récentes : chaque décision porte le numéro de l'avis décidé, pour qu'une reprise puisse
-- retirer de la fiche contexte le NO-GO qu'elle conteste. Le texte envoyé à l'IA n'en dépend pas.
create or replace function public.decisions_recentes(p_limite int)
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
             jsonb_build_object('sens', 'go', 'idweb', o.idweb, 'objet', o.objet, 'client', o.client, 'classement', o.classement) as decision
      from public.offres o
      where o.statut = 'retenue' and o.decide_le is not null and o.classement is not null
      union all
      select e.ecarte_le, e.idweb,
             jsonb_build_object('sens', 'no_go', 'idweb', e.idweb, 'client', e.client, 'raison', coalesce(e.raison, ''))
      from public.offres_ecartees e
      where e.motif = 'no_go' and e.ecarte_le is not null
    ) u
    order by u.le desc, u.idweb collate "C" desc
    limit p_limite
  ) d;
$$;

revoke execute on function public.decisions_recentes(int) from public, anon, authenticated;
grant execute on function public.decisions_recentes(int) to service_role;
