/** Collecte manuelle et suivi des collectes (clé de service, après `exigerRole("administrateur")`). */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Utilisateur } from "@/lib/auth/droits";
import * as boamp from "@/lib/boamp/client";
import { lancerCollecte, type Dependances, type ResultatCollecte } from "@/lib/circuit/collecte";
import type { Depot } from "@/lib/circuit/depot";
import { suivreCollecte } from "@/lib/arret-serveur";
import { config } from "@/lib/config";
import { creerCompteurIa } from "@/lib/ia/consommation";
import { appelIaOuNull } from "@/lib/offres/actions-communes";
import { refusSiPasAdministrateur, verifier } from "./commun";
import type { EtatCollecte } from "./phrases-collecte";

/** Même délai que le circuit : une collecte sans activité depuis 30 minutes ne bloque plus. */
const VERROU_PERIME_MS = 30 * 60_000;
const NB_HISTORIQUE = 30;

/**
 * Dépendances de `lancerCollecte` hors dépôt, communes au bouton de l'administrateur et au planificateur.
 * À créer pour chaque collecte : le compteur de consommation de l'IA part de zéro, l'échéance part du lancement.
 */
export function dependancesCollecte(): Omit<Dependances, "depot"> {
  const compteur = creerCompteurIa();
  return {
    boamp,
    appelIa: appelIaOuNull(compteur.surReponse),
    maintenant: () => new Date(),
    consommationIa: compteur.consommation,
    dureeMaxMs: config.dureeMaxCollecteMin * 60_000,
    // Registre du processus : l'arrêt du serveur attend la collecte, ou la ferme en échec au second signal.
    suivi: suivreCollecte,
  };
}

export type Lancement =
  | { ok: false; message: string }
  | { ok: true; idCollecte: number; executer: (d: Omit<Dependances, "depot">) => Promise<ResultatCollecte> };

/**
 * Prépare une collecte manuelle des 300 derniers avis : vérifie les mots-clés, puis ouvre la collecte
 * tout de suite (le verrou est pris avant de rendre la main). `executer` la déroule ensuite, en
 * arrière-plan, sous le même numéro : la page peut suivre sa progression dès le clic.
 */
export async function preparerCollecteManuelle(depot: Depot, u: Utilisateur, maintenant = new Date()): Promise<Lancement> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  if ((await depot.motsClesActifs()).length === 0) {
    return { ok: false, message: "Aucun mot-clé actif : ajoutez des mots-clés avant de lancer une collecte." };
  }
  await depot.libererVerrousPerimes(new Date(maintenant.getTime() - VERROU_PERIME_MS));
  const idCollecte = await depot.ouvrirCollecte({ declencheur: "manuel", lancePar: u.id });
  if (idCollecte === null) {
    return { ok: false, message: "Une collecte est déjà en cours. Attendez sa fin pour en lancer une autre." };
  }

  // Le circuit reçoit un dépôt dont le verrou est déjà pris : il ne le reprend pas une seconde fois.
  const depotOuvert: Depot = {
    ...depot,
    libererVerrousPerimes: async () => 0,
    ouvrirCollecte: async () => idCollecte,
  };
  return {
    ok: true,
    idCollecte,
    executer: (d) => lancerCollecte({ ...d, depot: depotOuvert }, { declencheur: "manuel", lancePar: u.id, mode: "derniers_300" }),
  };
}

type Ligne = Record<string, unknown>;
const COLONNES = "id, statut, declencheur, lance_par, debut, fin, nb_recus, nb_nouveaux, nb_ecartes_mots, nb_ecartes_ia, nb_retenus, nb_en_attente, nb_rectificatifs, erreur, avertissement, ia_appels, ia_jetons_entree, ia_jetons_sortie, ia_jetons_cache_lus, ia_jetons_cache_ecrits, cout_usd, cout_partiel";

function versEtat(l: Ligne): EtatCollecte {
  return {
    id: Number(l.id),
    statut: l.statut as EtatCollecte["statut"],
    declencheur: l.declencheur as EtatCollecte["declencheur"],
    debut: l.debut as string,
    fin: (l.fin as string | null) ?? null,
    nbRecus: Number(l.nb_recus ?? 0),
    nbNouveaux: Number(l.nb_nouveaux ?? 0),
    nbEcartesMots: Number(l.nb_ecartes_mots ?? 0),
    nbEcartesIa: Number(l.nb_ecartes_ia ?? 0),
    nbRetenus: Number(l.nb_retenus ?? 0),
    nbEnAttente: Number(l.nb_en_attente ?? 0),
    nbRectificatifs: Number(l.nb_rectificatifs ?? 0),
    erreur: (l.erreur as string | null) ?? null,
    avertissement: (l.avertissement as string | null) ?? null,
    iaAppels: Number(l.ia_appels ?? 0),
    iaJetonsEntree: Number(l.ia_jetons_entree ?? 0),
    iaJetonsSortie: Number(l.ia_jetons_sortie ?? 0),
    iaJetonsCacheLus: Number(l.ia_jetons_cache_lus ?? 0),
    iaJetonsCacheEcrits: Number(l.ia_jetons_cache_ecrits ?? 0),
    coutUsd: l.cout_usd === null || l.cout_usd === undefined ? null : Number(l.cout_usd),
    coutPartiel: l.cout_partiel === true,
  };
}

/** Une collecte, ou null si elle n'existe pas (ou plus : vidage). */
export async function lireCollecte(client: SupabaseClient, id: number): Promise<EtatCollecte | null> {
  const l = verifier("lire la collecte", await client.from("collectes").select(COLONNES).eq("id", id).maybeSingle());
  return l ? versEtat(l) : null;
}

/** La collecte en cours, s'il y en a une. */
export async function collecteEnCours(client: SupabaseClient): Promise<EtatCollecte | null> {
  const l = verifier("lire la collecte en cours", await client.from("collectes").select(COLONNES).eq("statut", "en_cours").maybeSingle());
  return l ? versEtat(l) : null;
}

export type LigneHistorique = EtatCollecte & { lancePar: string | null };

/** Les 30 dernières collectes, les plus récentes d'abord, avec le nom de qui les a lancées. */
export async function lireHistorique(client: SupabaseClient): Promise<LigneHistorique[]> {
  const r = await client.from("collectes").select(COLONNES).order("debut", { ascending: false }).order("id", { ascending: false }).limit(NB_HISTORIQUE);
  const lignes = verifier("lire l'historique des collectes", r) ?? [];
  const ids = [...new Set(lignes.map((l) => l.lance_par as string | null).filter((id): id is string => !!id))];
  const noms = new Map<string, string>();
  if (ids.length > 0) {
    const p = verifier("lire les noms des comptes", await client.from("profils").select("id, nom").in("id", ids)) ?? [];
    for (const x of p) noms.set(x.id as string, x.nom as string);
  }
  return lignes.map((l) => ({ ...versEtat(l), lancePar: l.lance_par ? (noms.get(l.lance_par as string) ?? null) : null }));
}
