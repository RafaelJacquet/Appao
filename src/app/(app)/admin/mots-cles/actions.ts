"use server";

import { revalidatePath } from "next/cache";
import { executerAdmin } from "@/lib/admin/commun";
import { ajouterMots, basculerMot, supprimerMot } from "@/lib/admin/mots-cles";
import { exigerRole } from "@/lib/auth/garde";
import type { ResultatAction } from "@/lib/circuit/decision";
import { idNumeriqueValide } from "@/lib/offres/actions-communes";
import { clientAdmin } from "@/lib/supabase/admin";

const REFUS_ID: ResultatAction = { ok: false, message: "Numéro de mot invalide." };

/** Ajoute un ou plusieurs mots (séparés par virgule, point-virgule ou saut de ligne). */
export async function actionAjouterMots(saisie: string): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const r = await executerAdmin("Ajout de mots-clés", () => ajouterMots(clientAdmin(), utilisateur, saisie));
  revalidatePath("/admin/mots-cles");
  return r;
}

/** Active ou désactive un mot. */
export async function actionBasculerMot(id: number): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const n = idNumeriqueValide(id);
  if (n === null) return REFUS_ID;
  const r = await executerAdmin(`Bascule du mot-clé n° ${n}`, () => basculerMot(clientAdmin(), utilisateur, n));
  revalidatePath("/admin/mots-cles");
  return r;
}

/** Supprime un mot de la banque. */
export async function actionSupprimerMot(id: number): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const n = idNumeriqueValide(id);
  if (n === null) return REFUS_ID;
  const r = await executerAdmin(`Suppression du mot-clé n° ${n}`, () => supprimerMot(clientAdmin(), utilisateur, n));
  revalidatePath("/admin/mots-cles");
  return r;
}
