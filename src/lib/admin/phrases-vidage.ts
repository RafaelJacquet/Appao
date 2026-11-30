/** Phrase des comptes du vidage : fonction pure, utilisée côté serveur comme côté client. */

export type ComptesVidage = { offres: number; ecartees: number; regles: number; collectes: number };

const nombre = (n: number, singulier: string, pluriel: string) => `${n.toLocaleString("fr-FR")} ${n > 1 ? pluriel : singulier}`;

/** « 42 offres, 1 318 offres écartées, 9 règles apprises, 31 collectes » */
export function phraseComptes(c: ComptesVidage): string {
  return [
    nombre(c.offres, "offre", "offres"),
    nombre(c.ecartees, "offre écartée", "offres écartées"),
    nombre(c.regles, "règle apprise", "règles apprises"),
    nombre(c.collectes, "collecte", "collectes"),
  ].join(", ");
}

function total(c: ComptesVidage): number {
  return c.offres + c.ecartees + c.regles + c.collectes;
}

/** Récapitulatif avant vidage : « Seront supprimés : 11 offres, 6 offres écartées, 1 règle apprise, 0 collecte. » */
export function phraseRecapitulatif(c: ComptesVidage): string {
  const n = total(c);
  return `${n === 0 ? "Rien à supprimer" : n > 1 ? "Seront supprimés" : "Sera supprimé"} : ${phraseComptes(c)}.`;
}

/** Après le vidage : « Supprimés : 11 offres, 6 offres écartées, 1 règle apprise, 0 collecte. » */
export function phraseSupprime(c: ComptesVidage): string {
  return `${total(c) > 1 ? "Supprimés" : "Supprimé"} : ${phraseComptes(c)}.`;
}
