"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { dependancesCollecte, preparerCollecteManuelle } from "@/lib/admin/collecte";
import { executerAdmin } from "@/lib/admin/commun";
import { exigerRole } from "@/lib/auth/garde";
import type { ResultatAction } from "@/lib/circuit/decision";
import { creerDepotSupabase } from "@/lib/circuit/depot-supabase";

export type ResultatLancement = ResultatAction & { idCollecte?: number };

/**
 * Lance une collecte des 300 derniers avis et rend la main tout de suite : la collecte est ouverte
 * (verrou pris) avant la réponse, puis déroulée après elle par `after()`. La page suit sa progression.
 */
export async function actionLancerCollecte(): Promise<ResultatLancement> {
  const utilisateur = await exigerRole("administrateur");
  let lancee: number | undefined;
  const r = await executerAdmin("Collecte manuelle", async () => {
    const lancement = await preparerCollecteManuelle(creerDepotSupabase(), utilisateur);
    if (!lancement.ok) return lancement;
    const dependances = dependancesCollecte();
    lancee = lancement.idCollecte;
    after(async () => {
      // `lancerCollecte` ne lève pas : ses erreurs ferment la collecte, avec un message, et sont journalisées.
      await lancement.executer(dependances);
    });
    return { ok: true, message: "Collecte lancée : la progression s'affiche ci-dessous." } as ResultatAction;
  });
  revalidatePath("/admin/collecte");
  return lancee === undefined ? r : { ...r, idCollecte: lancee };
}
