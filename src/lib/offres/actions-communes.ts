/** Outils partagés par les Server Actions des pages d'offres. */
import "server-only";
import { creerDepotSupabase } from "@/lib/circuit/depot-supabase";
import type { ResultatAction } from "@/lib/circuit/decision";
import { creerAppelIa, ErreurIa, type AppelIa, type InfosAppel } from "@/lib/ia/client";

/**
 * Appel à l'IA, ou null sans clé d'API (les fonctions du circuit savent s'en passer).
 * `surReponse` : reçoit le modèle et la consommation de chaque appel réussi (coût d'une collecte).
 */
export function appelIaOuNull(surReponse?: (infos: InfosAppel) => void): AppelIa | null {
  try {
    return creerAppelIa({ surReponse });
  } catch (e) {
    if (e instanceof ErreurIa && e.motif === "sans_cle") return null;
    throw e;
  }
}

/** Numéro d'avis reçu d'un formulaire ou d'un appel direct : chaîne non vide, sinon null. */
export function idwebValide(idweb: unknown): string | null {
  return typeof idweb === "string" && /^[0-9A-Za-z-]{1,40}$/.test(idweb) ? idweb : null;
}

export const REFUS_NUMERO: ResultatAction = { ok: false, message: "Numéro d'avis invalide." };

/**
 * Exécute une action du circuit avec le dépôt (clé de service). Une panne imprévue (base injoignable…)
 * est journalisée côté serveur et rendue à l'utilisateur par un message fixe.
 */
export async function executer(
  nom: string,
  idweb: string,
  action: (depot: ReturnType<typeof creerDepotSupabase>) => Promise<ResultatAction>,
): Promise<ResultatAction> {
  try {
    const r = await action(creerDepotSupabase());
    // Seuls `ok` et `message` partent vers le navigateur.
    return { ok: r.ok, message: r.message } as ResultatAction;
  } catch (e) {
    console.error(`${nom} sur l'offre ${idweb} : échec imprévu.`, e);
    return { ok: false, message: "L'action n'a pas abouti. Réessayez dans un instant." };
  }
}

/** Résultat affiché par la zone d'annonce : pour l'administrateur, les règles contestées qu'il peut désactiver. */
export type ResultatAffiche = ResultatAction & { reglesADesactiver?: { id: number; texte: string }[] };

/** Identifiant numérique (règle, mot-clé…) reçu d'un appel direct : entier positif, sinon null. */
export function idNumeriqueValide(id: unknown): number | null {
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Message de reprise pour l'administrateur, qui lit lui-même le signalement : la phrase du circuit
 * « L'administrateur verra que… » est remplacée par une invitation à désactiver la règle.
 */
export function messageRepriseAdministrateur(message: string, reglesContestees: number[]): string {
  const base = message.replace(/\s*L'administrateur verra que .*$/, "");
  if (reglesContestees.length === 0) return base;
  const suite =
    reglesContestees.length === 1
      ? `La règle n° ${reglesContestees[0]} est marquée contestée : vous pouvez la désactiver dès maintenant.`
      : `Les règles n° ${reglesContestees.join(", ")} sont marquées contestées : vous pouvez les désactiver dès maintenant.`;
  return `${base} ${suite}`;
}
