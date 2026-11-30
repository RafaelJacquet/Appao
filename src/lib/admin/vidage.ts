/** Vider les offres (spec section 6) : comptes, mots-clés et socle conservés. */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Utilisateur } from "@/lib/auth/droits";
import { refusSiPasAdministrateur, verifier } from "./commun";
import { MOT_DE_CONFIRMATION } from "./constantes";
import { phraseSupprime, type ComptesVidage } from "./phrases-vidage";

export type { ComptesVidage } from "./phrases-vidage";

export type ResultatVidage = { ok: true; message: string; supprime: ComptesVidage } | { ok: false; message: string };

function versComptes(brut: unknown): ComptesVidage {
  const o = (brut ?? {}) as Record<string, unknown>;
  return { offres: Number(o.offres), ecartees: Number(o.ecartees), regles: Number(o.regles), collectes: Number(o.collectes) };
}

/** Ce que le vidage supprimerait maintenant. */
export async function compterAvantVidage(client: SupabaseClient): Promise<ComptesVidage> {
  return versComptes(verifier("compter les offres", await client.rpc("compter_avant_vidage")));
}

/** Vide offres, écartées, règles apprises et collectes si la confirmation vaut exactement `RÉINITIALISER`. */
export async function viderOffres(client: SupabaseClient, u: Utilisateur, confirmation: string): Promise<ResultatVidage> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  if (confirmation !== MOT_DE_CONFIRMATION) return { ok: false, message: "Tapez exactement RÉINITIALISER pour confirmer." };

  const r = await client.rpc("vider_offres");
  if (r.error?.message === "collecte_en_cours") {
    return { ok: false, message: "Une collecte est en cours. Réessayez quand elle sera terminée." };
  }
  const supprime = versComptes(verifier("vider les offres", r));
  return {
    ok: true,
    message: `Offres vidées. ${phraseSupprime(supprime)}`,
    supprime,
  };
}
