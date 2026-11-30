"use server";

import { revalidatePath } from "next/cache";
import { executerAdmin } from "@/lib/admin/commun";
import { enregistrerSocle } from "@/lib/admin/fiche";
import { basculerRegle, modifierRegle, supprimerRegle } from "@/lib/admin/regles";
import { exigerRole } from "@/lib/auth/garde";
import type { ResultatAction } from "@/lib/circuit/decision";
import { idNumeriqueValide } from "@/lib/offres/actions-communes";
import { clientAdmin } from "@/lib/supabase/admin";

const REFUS_ID: ResultatAction = { ok: false, message: "Numéro de règle invalide." };

/** Les règles s'affichent aussi dans « Écartées » (règle responsable d'un écart). */
function revaliderRegles() {
  revalidatePath("/admin/fiche-contexte");
  revalidatePath("/ecartees");
}

/** Enregistre le socle ; il n'est plus marqué provisoire. */
export async function actionEnregistrerSocle(contenu: string): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const r = await executerAdmin("Enregistrement du socle", () => enregistrerSocle(clientAdmin(), utilisateur, contenu));
  revalidatePath("/admin/fiche-contexte");
  return r;
}

/** Modifie le texte d'une règle apprise. */
export async function actionModifierRegle(id: number, texte: string): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const n = idNumeriqueValide(id);
  if (n === null) return REFUS_ID;
  const r = await executerAdmin(`Modification de la règle n° ${n}`, () => modifierRegle(clientAdmin(), utilisateur, n, texte));
  revaliderRegles();
  return r;
}

/** Désactive ou réactive une règle apprise. */
export async function actionBasculerRegle(id: number): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const n = idNumeriqueValide(id);
  if (n === null) return REFUS_ID;
  const r = await executerAdmin(`Bascule de la règle n° ${n}`, () => basculerRegle(clientAdmin(), utilisateur, n));
  revaliderRegles();
  return r;
}

/** Supprime une règle apprise ; les offres qu'elle a écartées restent écartées, sans règle. */
export async function actionSupprimerRegle(id: number): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const n = idNumeriqueValide(id);
  if (n === null) return REFUS_ID;
  const r = await executerAdmin(`Suppression de la règle n° ${n}`, () => supprimerRegle(clientAdmin(), utilisateur, n));
  revaliderRegles();
  return r;
}
