/** Phrases de la collecte (progression, bilan, durée) : fonctions pures, utilisées côté serveur comme côté client. */

export type EtatCollecte = {
  id: number;
  statut: "en_cours" | "terminee" | "echouee";
  declencheur: "auto" | "manuel";
  debut: string;
  fin: string | null;
  nbRecus: number;
  nbNouveaux: number;
  nbEcartesMots: number;
  nbEcartesIa: number;
  nbRetenus: number;
  nbEnAttente: number;
  nbRectificatifs: number;
  erreur: string | null;
  /** Remarque de fin (clé d'API absente, offres non reclassées…) ; null s'il n'y en a pas. */
  avertissement: string | null;
  /** Consommation de l'IA pendant la collecte (appels réussis). */
  iaAppels: number;
  iaJetonsEntree: number; // entrée non mise en cache
  iaJetonsSortie: number;
  iaJetonsCacheLus: number;
  iaJetonsCacheEcrits: number;
  /** Coût en dollars ; null : non mesuré (collecte antérieure à la mesure). */
  coutUsd: number | null;
  /** Une partie de la consommation n'a pas pu être chiffrée : `coutUsd` est un minimum. */
  coutPartiel: boolean;
};

const fr = (n: number) => n.toLocaleString("fr-FR");
/** Accord français : pluriel à partir de 2. */
const accord = (n: number, singulier: string, pluriel: string) => `${fr(n)} ${n > 1 ? pluriel : singulier}`;

/**
 * Arrivée des avis, qui s'additionne toujours : nouveaux = écartés par mots-clés + rectificatifs + gardés
 * pour le tri par l'IA. « 300 avis reçus, dont 300 nouveaux : 227 écartés par mots-clés, 46 rectificatifs,
 * 27 gardés pour le tri par l'IA. »
 */
function phraseArrivee(e: EtatCollecte): string {
  const recus = accord(e.nbRecus, "avis reçu", "avis reçus");
  if (e.nbNouveaux === 0) return `${recus}, aucun nouveau.`;
  const gardes = Math.max(0, e.nbNouveaux - e.nbEcartesMots - e.nbRectificatifs);
  return (
    `${recus}, dont ${accord(e.nbNouveaux, "nouveau", "nouveaux")} : ${accord(e.nbEcartesMots, "écarté", "écartés")} par mots-clés, ` +
    `${accord(e.nbRectificatifs, "rectificatif", "rectificatifs")}, ${accord(gardes, "gardé", "gardés")} pour le tri par l'IA.`
  );
}

/**
 * Tri par l'IA, seulement s'il y a eu quelque chose à trier ou en attente. Les compteurs du tri comprennent
 * les offres restées en attente des collectes précédentes : la phrase le dit quand elles dépassent ce que
 * cette collecte a gardé. Null s'il n'y a rien à dire.
 */
function phraseTri(e: EtatCollecte): string | null {
  const tries = e.nbRetenus + e.nbEcartesIa;
  if (tries + e.nbEnAttente === 0) return null;
  const gardes = Math.max(0, e.nbNouveaux - e.nbEcartesMots - e.nbRectificatifs);
  const titre = tries + e.nbEnAttente > gardes ? "Tri par l'IA, offres en attente des collectes précédentes comprises" : "Tri par l'IA";
  const tri = `${titre} : ${accord(e.nbRetenus, "retenue", "retenues")}, ${accord(e.nbEcartesIa, "écartée", "écartées")}.`;
  return e.nbEnAttente > 0 ? `${tri} ${fr(e.nbEnAttente)} en attente.` : tri;
}

/** Les phrases du bilan, une par ligne à l'écran : l'arrivée, puis le tri s'il y en a eu un. */
export function phrasesBilan(e: EtatCollecte): string[] {
  const tri = phraseTri(e);
  return tri ? [phraseArrivee(e), tri] : [phraseArrivee(e)];
}

/** Bilan d'une collecte terminée (ou arrêtée), en un texte. */
export function phraseBilan(e: EtatCollecte): string {
  return phrasesBilan(e).join(" ");
}

/**
 * Pendant la collecte : les compteurs ne bougent qu'après le tri par mots-clés, puis à chaque lot trié par l'IA.
 * Mêmes phrases que le bilan, en cours.
 */
export function phraseProgression(e: EtatCollecte): string {
  if (e.nbRecus === 0) return "Lecture des avis du BOAMP et tri par mots-clés…";
  return phraseBilan(e).replace(/\.$/, "…");
}

/** « 45 s », « 2 min 14 s », « 1 h 3 min » ; null si la collecte n'est pas finie. */
export function dureeLisible(debut: string, fin: string | null): string | null {
  if (!fin) return null;
  const secondes = Math.max(0, Math.round((Date.parse(fin) - Date.parse(debut)) / 1000));
  if (secondes < 60) return `${secondes} s`;
  const minutes = Math.floor(secondes / 60);
  if (minutes < 60) return `${minutes} min ${secondes % 60} s`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Ce qu'il faut d'une collecte pour en dire le coût. */
type Cout = Pick<
  EtatCollecte,
  "iaAppels" | "iaJetonsEntree" | "iaJetonsSortie" | "iaJetonsCacheLus" | "iaJetonsCacheEcrits" | "coutUsd" | "coutPartiel"
>;

const dollars = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Symbole après le montant, séparé par une espace insécable. */
const $ = "\u00a0$";

/**
 * « 0,43 $ » ; « moins de 0,01 $ » (au moins un appel, coût nul ou sous le centime) ; « 0 $ » (aucun appel) ;
 * « au moins 0,43 $ » (coût partiel) ; « Non mesuré » (coût nul en base : collecte antérieure à la mesure).
 */
export function coutLisible(e: Cout): string {
  if (e.coutUsd === null) return "Non mesuré";
  if (e.iaAppels === 0 && !e.coutPartiel) return `0${$}`;
  if (e.coutUsd < 0.01) return e.coutPartiel ? `moins de 0,01${$} connu` : `moins de 0,01${$}`;
  const montant = `${dollars.format(e.coutUsd)}${$}`;
  return e.coutPartiel ? `au moins ${montant}` : montant;
}

/** Jetons lus et écrits en cache, s'il y en a : « , dont 84 000 lus et 2 000 écrits en cache ». */
function detailCache(e: Cout): string {
  const parts = [e.iaJetonsCacheLus > 0 ? `${fr(e.iaJetonsCacheLus)} lus` : null, e.iaJetonsCacheEcrits > 0 ? `${fr(e.iaJetonsCacheEcrits)} écrits` : null].filter(
    (x): x is string => x !== null,
  );
  return parts.length === 0 ? "" : `, dont ${parts.join(" et ")} en cache`;
}

/**
 * Détail pour le survol : « 28 appels, 100 800 jetons en entrée, dont 84 000 lus en cache, 11 200 en sortie ».
 * L'entrée est la somme des trois catégories d'entrée (non mise en cache, lue et écrite en cache).
 */
export function detailCout(e: Cout): string {
  if (e.coutUsd === null && e.iaAppels === 0) return "Collecte antérieure à la mesure du coût";
  if (e.iaAppels === 0) return "Aucun appel à l'IA";
  const entree = e.iaJetonsEntree + e.iaJetonsCacheLus + e.iaJetonsCacheEcrits;
  const detail =
    `${accord(e.iaAppels, "appel", "appels")}, ${accord(entree, "jeton", "jetons")} en entrée${detailCache(e)}, ` + `${fr(e.iaJetonsSortie)} en sortie`;
  if (e.coutUsd === null) return `Coût non mesuré. ${detail}`;
  if (e.coutPartiel) return `Coût partiel : une partie de la consommation n'a pas pu être chiffrée (modèle absent de la table des tarifs). ${detail}`;
  return detail;
}

/** « Coût du tri par l'IA : 0,43 $ » (bilan, progression, journal de la collecte automatique). */
export function phraseCout(e: Cout): string {
  const cout = coutLisible(e);
  return `Coût du tri par l'IA : ${cout === "Non mesuré" ? "non mesuré" : cout}`;
}
