"use server";

import { revalidatePath } from "next/cache";
import { exigerRole } from "@/lib/auth/garde";
import { annulerGo, type ResultatAction } from "@/lib/circuit/decision";
import { executer, idwebValide, REFUS_NUMERO } from "@/lib/offres/actions-communes";

/** Annule un GO : l'offre revient dans « À décider ». */
export async function actionAnnulerGo(idweb: string): Promise<ResultatAction> {
  await exigerRole("administrateur", "validateur");
  const id = idwebValide(idweb);
  if (!id) return REFUS_NUMERO;
  const r = await executer("Annulation du GO", id, (depot) => annulerGo(depot, { idweb: id }));
  revalidatePath("/retenues");
  revalidatePath("/a-decider");
  return r;
}
