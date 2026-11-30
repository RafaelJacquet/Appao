/** Outils communs des opérations d'administration (clé de service, après `exigerRole("administrateur")`). */
import type { PostgrestError } from "@supabase/supabase-js";
import { peutAdministrer, type Utilisateur } from "@/lib/auth/droits";
import type { ResultatAction } from "@/lib/circuit/decision";

export type Refus = { ok: false; message: string };

export const REFUS_ROLE: Refus = { ok: false, message: "Action réservée à l'administrateur." };

/** Refus si l'utilisateur n'administre pas (seconde garde, après celle de l'action). */
export function refusSiPasAdministrateur(u: Utilisateur): Refus | null {
  return peutAdministrer(u.role) ? null : REFUS_ROLE;
}

/** Données d'une réponse Supabase, ou erreur levée (journalisée par l'action, message fixe à l'écran). */
export function verifier<T>(action: string, r: { data: T; error: PostgrestError | null }): T {
  if (r.error) throw new Error(`Impossible de ${action} (${r.error.code ?? "?"} : ${r.error.message}).`);
  return r.data;
}

/** « 1 mot », « 3 mots », « 0 mot ». */
export function nombre(n: number, singulier: string, pluriel: string): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? pluriel : singulier}`;
}

const ECHEC: ResultatAction = { ok: false, message: "L'action n'a pas abouti. Réessayez dans un instant." };

/** Exécute une opération d'administration : une panne imprévue est journalisée et rendue par un message fixe. */
export async function executerAdmin<T extends ResultatAction>(nom: string, operation: () => Promise<T>): Promise<T | ResultatAction> {
  try {
    return await operation();
  } catch (e) {
    console.error(`${nom} : échec imprévu.`, e);
    return ECHEC;
  }
}

/** Identifiant de compte reçu d'un appel direct : UUID, sinon null. */
export function idCompteValide(id: unknown): string | null {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
