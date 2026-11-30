import { quandCollecte } from "@/lib/format";
import { prochaineCollecte } from "@/lib/planificateur";

const heureParis = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", hourCycle: "h23" });
const jourParis = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" });

/** Nombre en français : le singulier couvre 0 et 1 (« 0 collecte », « 1 offre »). */
export function pluriel(n: number, singulier: string, plurielForme: string): string {
  return `${new Intl.NumberFormat("fr-FR").format(n)} ${n <= 1 ? singulier : plurielForme}`;
}

/** Phrase d'état en tête du tableau de bord. */
export function phraseEtat(
  c: { aDecider: number; derniereCollecte: { debut: string; statut: string } | null },
  maintenant: Date,
): string {
  const aDecider = c.aDecider === 0 ? "aucune offre à décider" : `${pluriel(c.aDecider, "offre", "offres")} à décider`;
  if (!c.derniereCollecte) return `Aucune collecte terminée pour le moment, ${aDecider}.`;
  const quand = quandCollecte(c.derniereCollecte.debut, maintenant);
  return c.derniereCollecte.statut === "echouee"
    ? `La dernière collecte a échoué ${quand}, ${aDecider}.`
    : `Dernière collecte ${quand}, ${aDecider}.`;
}

/**
 * Prochaine collecte automatique : « La prochaine collecte a lieu à 19h. » (ou « demain à 7h. »),
 * ou « La collecte automatique est désactivée. » quand le planificateur est coupé.
 */
export function phraseProchaineCollecte(planificateurActif: boolean, maintenant: Date): string {
  if (!planificateurActif) return "La collecte automatique est désactivée.";
  const prochaine = prochaineCollecte(maintenant);
  const heure = heureParis.formatToParts(prochaine).find((p) => p.type === "hour")?.value;
  const demain = jourParis.format(prochaine) !== jourParis.format(maintenant);
  return `La prochaine collecte a lieu ${demain ? "demain " : ""}à ${Number(heure)}h.`;
}

/** Texte de la page « À décider » vide : les offres qui attendent le tri, puis la prochaine collecte. */
export function texteADeciderVide(enAttenteTri: number, planificateurActif: boolean, maintenant: Date): string {
  const attente = enAttenteTri > 0 ? `${pluriel(enAttenteTri, "offre attend", "offres attendent")} le tri par l'IA. ` : "";
  return attente + phraseProchaineCollecte(planificateurActif, maintenant);
}
