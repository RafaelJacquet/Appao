/**
 * Types du circuit d'une offre. Ils se projettent champ pour champ sur les tables
 * `offres` et `offres_ecartees` (camelCase ↔ snake_case), sans les horodatages posés par la base.
 */
import type { ResultatTri } from "@/lib/ia/schemas";

export type StatutOffre = "en_attente_tri" | "a_decider" | "retenue";
export type ClassementOffre = "peut_faire" | "peut_apprendre";
export type MotifEcart = "mots_cles" | "ia" | "no_go" | "date_depassee" | "rectificatif_orphelin";

export type Offre = {
  idweb: string;
  objet: string;
  client: string | null;
  dateParution: string; // "AAAA-MM-JJ" ; "" si le BOAMP ne la donne pas (null en base)
  dateLimite: string | null; // ISO
  urlAvis: string;
  avis: Record<string, unknown>; // enregistrement brut du BOAMP
  texteAvis: string;
  motsTrouves: string[];
  statut: StatutOffre;
  classement: ClassementOffre | null;
  resume: string | null;
  infosCles: ResultatTri["infosCles"] | null;
  argumentaire: string | null;
  confiance: number | null;
  avisIaDefavorable: string | null;
  modifiee: boolean;
  reprise: boolean;
  decidePar: string | null;
  decideLe: string | null; // ISO
};

/** Offre écartée : conservation minimale. Écartée par mots-clés ou rectificatif orphelin : numéro seul. */
export type Ecart = {
  idweb: string;
  motif: MotifEcart;
  client: string | null;
  raison: string | null;
  regleId: number | null;
  confiance: number | null;
  decidePar: string | null;
  /** Horodatage de l'écart (ISO), posé par le dépôt : ignoré à l'écriture, toujours rempli à la lecture. */
  ecarteLe?: string;
};

/** Écart tel que le dépôt le renvoie. */
export type EcartLu = Ecart & { ecarteLe: string };

export type BilanCollecte = {
  nbRecus: number; // avis renvoyés par le BOAMP
  nbNouveaux: number; // avis de marché et rectificatifs dont le numéro était inconnu
  nbEcartesMots: number;
  nbEcartesIa: number;
  nbRetenus: number; // offres placées « à décider » par l'IA
  nbEnAttente: number; // offres restées en attente de tri (anciennes comprises)
  nbRectificatifs: number; // avis nouveaux qui sont des rectificatifs (appliqués ou gardés par leur seul numéro)
  // Consommation de l'IA pendant la collecte (appels réussis : tri et reclassement des rectificatifs).
  iaAppels: number;
  iaJetonsEntree: number; // entrée non mise en cache
  iaJetonsSortie: number;
  iaJetonsCacheLus: number;
  iaJetonsCacheEcrits: number;
  coutUsd: number | null; // null : non mesuré
  coutPartiel: boolean; // une partie de la consommation n'a pas pu être chiffrée : coutUsd est un minimum
};
