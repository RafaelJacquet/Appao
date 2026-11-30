/**
 * Compteurs du tableau de bord. Reçoit le client de session (RLS : tout compte actif peut lire).
 * Les comptes d'offres passent par `count: "exact", head: true` ; seules les collectes (une poignée de
 * lignes par jour) sont lues, par pages, pour être additionnées sans buter sur la limite de 1 000 lignes.
 */
import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

export type Compteurs = {
  /** Collectes achevées (terminées ou échouées) lancées dans la période ; une collecte en cours n'est pas comptée. */
  collectes: number;
  /** Parmi elles, celles qui ont échoué (leurs chiffres restent additionnés). */
  collectesEchouees: number;
  /** Une collecte tourne en ce moment (ses chiffres ne sont pas encore définitifs). */
  collecteEnCours: boolean;
  /**
   * Avis nouveaux (numéro encore inconnu) des collectes de la période. Pas les avis reçus : la collecte
   * automatique relit à chaque passage les avis du jour, que l'on compterait plusieurs fois.
   */
  avisNouveaux: number;
  ecartesMots: number;
  ecartesIa: number;
  /** État actuel, indépendant de la période. */
  aDecider: number;
  enAttenteTri: number;
  /** Offres retenues dont la décision tombe dans la période. */
  go: number;
  /** Écarts NO-GO prononcés dans la période. */
  noGo: number;
  /**
   * Dernière collecte achevée (terminée ou échouée), toutes périodes confondues, datée par son début
   * (comme l'historique des collectes).
   */
  derniereCollecte: { debut: string; statut: string } | null;
};

const PAGE = 1000; // `max_rows` de l'API

function erreur(action: string, e: PostgrestError): Error {
  return new Error(`Lecture impossible : ${action} (${e.code ?? "?"} : ${e.message}).`);
}

export async function lireCompteurs(supabase: SupabaseClient, depuis: Date): Promise<Compteurs> {
  const debut = depuis.toISOString();

  const compter = async (action: string, requete: PromiseLike<{ count: number | null; error: PostgrestError | null }>) => {
    const r = await requete;
    if (r.error) throw erreur(action, r.error);
    return r.count ?? 0;
  };
  const offres = (statut: string) =>
    supabase.from("offres").select("idweb", { count: "exact", head: true }).eq("statut", statut);

  const sommesCollectes = async () => {
    const somme = { collectes: 0, collectesEchouees: 0, avisNouveaux: 0, ecartesMots: 0, ecartesIa: 0 };
    for (let de = 0; ; de += PAGE) {
      const r = await supabase
        .from("collectes")
        .select("statut, nb_nouveaux, nb_ecartes_mots, nb_ecartes_ia")
        .gte("debut", debut)
        .neq("statut", "en_cours")
        .order("id")
        .range(de, de + PAGE - 1);
      if (r.error) throw erreur("lire les collectes", r.error);
      for (const l of r.data) {
        somme.collectes += 1;
        if (l.statut === "echouee") somme.collectesEchouees += 1;
        somme.avisNouveaux += Number(l.nb_nouveaux ?? 0);
        somme.ecartesMots += Number(l.nb_ecartes_mots ?? 0);
        somme.ecartesIa += Number(l.nb_ecartes_ia ?? 0);
      }
      if (r.data.length < PAGE) return somme;
    }
  };

  const derniere = async () => {
    const r = await supabase
      .from("collectes")
      .select("debut, statut")
      .not("fin", "is", null)
      .order("fin", { ascending: false })
      .limit(1);
    if (r.error) throw erreur("lire la dernière collecte", r.error);
    const l = r.data[0];
    return l ? { debut: new Date(l.debut as string).toISOString(), statut: l.statut as string } : null;
  };

  const [sommes, enCours, aDecider, enAttenteTri, go, noGo, derniereCollecte] = await Promise.all([
    sommesCollectes(),
    compter("compter les collectes en cours", supabase.from("collectes").select("id", { count: "exact", head: true }).eq("statut", "en_cours")),
    compter("compter les offres à décider", offres("a_decider")),
    compter("compter les offres en attente de tri", offres("en_attente_tri")),
    compter("compter les offres retenues", offres("retenue").gte("decide_le", debut)),
    compter(
      "compter les NO-GO",
      supabase.from("offres_ecartees").select("idweb", { count: "exact", head: true }).eq("motif", "no_go").gte("ecarte_le", debut),
    ),
    derniere(),
  ]);

  return { ...sommes, collecteEnCours: enCours > 0, aDecider, enAttenteTri, go, noGo, derniereCollecte };
}
