/** Mise en forme des dates et des libellés pour l'interface (fonctions pures, heure de Paris). */
import type { ClassementOffre, MotifEcart } from "@/lib/circuit/types";
import type { ResultatTri } from "@/lib/ia/schemas";

/** Une date limite est « proche » à moins de 7 jours (jours du calendrier de Paris). */
const JOURS_PROCHE = 7;

const jourParis = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const formatCourt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });

/** Numéro du jour (jours écoulés depuis 1970) du calendrier de Paris pour un instant donné. */
function numeroJourParis(instant: Date): number {
  return Date.parse(`${jourParis.format(instant)}T00:00:00Z`) / 86_400_000;
}

export type Delai = { libelle: string; proche: boolean; depasse: boolean };

/** Délai avant une date limite : « aujourd'hui », « demain », « dans N jours », « dépassée » ou « Non précisée ». */
export function delaiRestant(dateLimite: string | null, maintenant: Date): Delai {
  if (dateLimite === null) return { libelle: "Non précisée", proche: false, depasse: false };
  const limite = new Date(dateLimite);
  if (limite.getTime() <= maintenant.getTime()) return { libelle: "dépassée", proche: false, depasse: true };
  const jours = numeroJourParis(limite) - numeroJourParis(maintenant);
  const proche = jours < JOURS_PROCHE;
  if (jours === 0) return { libelle: "aujourd'hui", proche, depasse: false };
  if (jours === 1) return { libelle: "demain", proche, depasse: false };
  return { libelle: `dans ${jours} jours`, proche, depasse: false };
}

/** Date courte en heure de Paris : « 3 déc. ». */
export function dateCourte(iso: string): string {
  return formatCourt.format(new Date(iso));
}

export function libelleClassement(c: ClassementOffre | null): string {
  if (c === "peut_faire") return "Peut faire";
  if (c === "peut_apprendre") return "Peut apprendre";
  return "Non classée";
}

const MOTIFS: Record<MotifEcart, string> = {
  ia: "Par l'IA",
  no_go: "NO-GO",
  date_depassee: "Date dépassée",
  mots_cles: "Par mots-clés",
  rectificatif_orphelin: "Rectificatif sans offre",
};

export function libelleMotif(m: MotifEcart): string {
  return MOTIFS[m];
}

const MODALITES: Record<ResultatTri["infosCles"]["modalite"], string> = {
  sur_place: "sur place",
  a_distance: "à distance",
  mixte: "mixte",
  non_precise: "modalité non précisée",
};

export function libelleModalite(m: ResultatTri["infosCles"]["modalite"]): string {
  return MODALITES[m];
}

/**
 * Lien de l'avis sur le BOAMP, toujours construit à partir du numéro (encodé) :
 * aucune adresse venue de l'API n'est reprise telle quelle dans un lien.
 */
export function urlBoamp(idweb: string): string {
  return `https://www.boamp.fr/pages/avis/?q=idweb:${encodeURIComponent(idweb)}`;
}

const heureParis = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", minute: "2-digit", hourCycle: "h23" });

/** Quand une collecte s'est achevée : « ce matin à 7h00 », « hier à 7h00 », « le 24 nov. à 7h00 ». */
export function quandCollecte(fin: string, maintenant: Date): string {
  const instant = new Date(fin);
  const parties = Object.fromEntries(heureParis.formatToParts(instant).map((p) => [p.type, p.value]));
  const heure = `${Number(parties.hour)}h${parties.minute}`;
  const ecart = numeroJourParis(maintenant) - numeroJourParis(instant);
  if (ecart === 0) {
    const h = Number(parties.hour);
    const moment = h < 12 ? "ce matin" : h < 18 ? "cet après-midi" : "ce soir";
    return `${moment} à ${heure}`;
  }
  if (ecart === 1) return `hier à ${heure}`;
  return `le ${dateCourte(fin)} à ${heure}`;
}
