/** Reprise d'une offre écartée par l'IA ou par un NO-GO (spec 4.6). */
import type { AvisBoamp } from "@/lib/boamp/avis";
import { ErreurBoamp } from "@/lib/boamp/client";
import { ErreurIa, type AppelIa } from "@/lib/ia/client";
import type { FicheContexte } from "@/lib/ia/fiche-contexte";
import { trierOffre } from "@/lib/ia/tri";
import { trouverMots } from "@/lib/tri/mots-cles";
import type { ResultatAction } from "./decision";
import type { Depot } from "./depot";
import type { EcartLu, MotifEcart, Offre } from "./types";

export type DependancesReprise = {
  depot: Depot;
  appelIa: AppelIa | null;
  recupererAvisParIdweb: (id: string) => Promise<AvisBoamp | null>;
};

/** Seuls les écarts par l'IA et par un NO-GO se reprennent (spec 4.6). */
const MOTIFS_REPRIS: MotifEcart[] = ["ia", "no_go"];
const MESSAGE_CHANGEE = "Cette offre a changé entre-temps. Rechargez la page.";

type Classement = Pick<Offre, "classement" | "resume" | "infosCles" | "argumentaire" | "confiance" | "avisIaDefavorable">;

const SANS_IA: Classement = {
  classement: "peut_apprendre",
  resume: null,
  infosCles: null,
  argumentaire: null,
  confiance: null,
  avisIaDefavorable: null,
};

/**
 * Fiche sans ce que la reprise conteste : la règle appliquée par l'écart, les règles tirées de ce numéro,
 * et le NO-GO repris parmi les décisions récentes. Sinon l'IA reclasserait l'offre sous l'influence de la
 * décision même qu'on remet en cause.
 */
export function ficheSansEcartRepris(fiche: FicheContexte, ecart: EcartLu): FicheContexte {
  return {
    ...fiche,
    regles: fiche.regles.filter((r) => r.id !== ecart.regleId && r.origineIdweb !== ecart.idweb),
    decisions: fiche.decisions.filter((x) => !(x.sens === "no_go" && x.idweb === ecart.idweb)),
  };
}

/**
 * Recharge l'avis du BOAMP, le fait reclasser par l'IA sans possibilité de refus, puis remplace
 * atomiquement l'écart par l'offre « à décider », marquée reprise, à condition que l'écart n'ait pas
 * changé depuis sa lecture (sinon : refus, rien n'est écrit). Dans la même opération, le dépôt marque
 * contestées (elles restent actives) la règle responsable de l'écart et, pour un NO-GO, la règle
 * tirée de cette décision.
 * La fiche donnée à l'IA exclut la règle et la décision contestées (`ficheSansEcartRepris`).
 * Sans clé d'API : reprise sans résumé, « peut apprendre », confiance nulle.
 * IA en panne ou BOAMP injoignable : refus, l'écart est conservé.
 */
export async function reprendreOffre(
  d: DependancesReprise,
  e: { idweb: string },
): Promise<ResultatAction & { reglesContestees?: number[] }> {
  const { depot } = d;
  const ecart = await depot.lireEcart(e.idweb);
  if (!ecart) return { ok: false, message: "Cette offre n'est pas dans les offres écartées." };
  if (ecart.motif === "date_depassee") {
    return { ok: false, message: "Cette offre ne peut pas être reprise : sa date limite est dépassée." };
  }
  if (!MOTIFS_REPRIS.includes(ecart.motif)) {
    return { ok: false, message: "Cette offre ne peut pas être reprise : seul son numéro a été conservé." };
  }

  let avis: AvisBoamp | null;
  try {
    avis = await d.recupererAvisParIdweb(e.idweb);
  } catch (err) {
    if (!(err instanceof ErreurBoamp)) throw err;
    // Le détail technique reste côté serveur ; l'utilisateur reçoit un message fixe.
    console.error(`Reprise de l'offre ${e.idweb} : échec du BOAMP.`, err);
    return { ok: false, message: "Le BOAMP ne répond pas. Réessayez plus tard." };
  }
  if (!avis) return { ok: false, message: "L'avis n'est plus disponible sur le BOAMP." };

  let classement: Classement = SANS_IA;
  let sansCle = d.appelIa === null;
  if (d.appelIa) {
    try {
      const fiche = ficheSansEcartRepris(await depot.lireFiche(), ecart);
      const t = await trierOffre(avis, fiche, d.appelIa, { interdireRefus: true });
      if (t.classement === "ne_peut_pas") {
        throw new ErreurIa("Tri sans refus : l'IA a quand même renvoyé « ne_peut_pas ».", "sortie_invalide");
      }
      classement = {
        classement: t.classement,
        resume: t.resume,
        infosCles: t.infosCles,
        argumentaire: t.argumentaire,
        confiance: t.confiance,
        avisIaDefavorable: t.refusEvite ?? null,
      };
    } catch (err) {
      if (!(err instanceof ErreurIa)) throw err;
      if (err.motif !== "sans_cle") {
        console.error(`Reprise de l'offre ${e.idweb} : échec du tri par l'IA.`, err);
        return { ok: false, message: "L'IA n'a pas pu reclasser l'offre. Réessayez plus tard." };
      }
      sansCle = true;
    }
  }

  const offre: Offre = {
    idweb: e.idweb,
    objet: avis.objet,
    client: avis.client,
    dateParution: avis.dateParution,
    dateLimite: avis.dateLimite,
    urlAvis: avis.urlAvis,
    avis: avis.brut,
    texteAvis: avis.texte,
    motsTrouves: trouverMots(avis.texte, await depot.motsClesActifs()),
    statut: "a_decider",
    ...classement,
    modifiee: false,
    reprise: true,
    decidePar: null,
    decideLe: null,
  };

  // Atomique : refusé si l'écart a été repris ou ré-écrit pendant le rechargement et le tri.
  const repris = await depot.reprendreEcart(offre, ecart);
  if (!repris) return { ok: false, message: MESSAGE_CHANGEE };
  const { reglesContestees } = repris;

  const messages = ["Offre reprise : elle revient dans « À décider »."];
  if (sansCle) messages.push("Clé d'API Claude absente : l'offre n'a ni résumé ni classement de l'IA.");
  if (reglesContestees.length === 1) {
    messages.push(`L'administrateur verra que la règle n° ${reglesContestees[0]} est contestée.`);
  } else if (reglesContestees.length > 1) {
    messages.push(`L'administrateur verra que les règles n° ${reglesContestees.join(", ")} sont contestées.`);
  }
  return { ok: true, message: messages.join(" "), reglesContestees };
}
