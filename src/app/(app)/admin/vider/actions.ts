"use server";

import { revalidatePath } from "next/cache";
import { executerAdmin } from "@/lib/admin/commun";
import { viderOffres, type ResultatVidage } from "@/lib/admin/vidage";
import { exigerRole } from "@/lib/auth/garde";
import { clientAdmin } from "@/lib/supabase/admin";

/** Vide offres, écartées, règles apprises et collectes ; la saisie doit valoir exactement `RÉINITIALISER`. */
export async function actionVider(confirmation: string): Promise<ResultatVidage> {
  const utilisateur = await exigerRole("administrateur");
  const r = await executerAdmin("Vidage des offres", () => viderOffres(clientAdmin(), utilisateur, confirmation));
  // Toutes les pages d'offres, le tableau de bord et l'administration changent.
  revalidatePath("/", "layout");
  return r as ResultatVidage;
}
