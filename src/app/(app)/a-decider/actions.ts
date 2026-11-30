"use server";

import { revalidatePath } from "next/cache";
import { exigerRole } from "@/lib/auth/garde";
import { deciderGo, deciderNoGo, type ResultatAction } from "@/lib/circuit/decision";
import { appelIaOuNull, executer, idwebValide, REFUS_NUMERO } from "@/lib/offres/actions-communes";

/** GO : l'offre passe dans « Retenues ». */
export async function actionGo(idweb: string): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur", "validateur");
  const id = idwebValide(idweb);
  if (!id) return REFUS_NUMERO;
  const r = await executer("GO", id, (depot) => deciderGo(depot, { idweb: id, par: utilisateur.id, maintenant: new Date() }));
  revalidatePath("/a-decider");
  revalidatePath("/retenues");
  return r;
}

/** NO-GO : l'offre part dans « Écartées » avec la phrase, et une règle est apprise si possible. */
export async function actionNoGo(idweb: string, phrase: string): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur", "validateur");
  const id = idwebValide(idweb);
  if (!id) return REFUS_NUMERO;
  if (typeof phrase !== "string") return { ok: false, message: "Écrivez une phrase de justification (10 caractères au moins)." };
  const r = await executer("NO-GO", id, (depot) => deciderNoGo(depot, appelIaOuNull(), { idweb: id, phrase, par: utilisateur.id }));
  revalidatePath("/a-decider");
  revalidatePath("/ecartees");
  return r;
}
