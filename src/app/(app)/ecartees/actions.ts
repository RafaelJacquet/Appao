"use server";

import { revalidatePath } from "next/cache";
import { desactiverRegle, textesDesRegles } from "@/lib/admin/regles";
import { peutAdministrer } from "@/lib/auth/droits";
import { exigerRole } from "@/lib/auth/garde";
import { recupererAvisParIdweb } from "@/lib/boamp/client";
import type { ResultatAction } from "@/lib/circuit/decision";
import { reprendreOffre } from "@/lib/circuit/reprise";
import {
  appelIaOuNull,
  executer,
  idNumeriqueValide,
  idwebValide,
  messageRepriseAdministrateur,
  REFUS_NUMERO,
  type ResultatAffiche,
} from "@/lib/offres/actions-communes";
import { clientAdmin } from "@/lib/supabase/admin";

export type ResultatReprise = ResultatAffiche & { reglesContestees?: number[] };

/**
 * Reprend une offre écartée par l'IA ou par un NO-GO : elle revient dans « À décider », marquée reprise.
 * Les règles contestées sont renvoyées ; l'administrateur reçoit aussi leur texte, pour les désactiver aussitôt.
 */
export async function actionReprendre(idweb: string): Promise<ResultatReprise> {
  const utilisateur = await exigerRole("administrateur", "validateur");
  const id = idwebValide(idweb);
  if (!id) return REFUS_NUMERO;
  let reglesContestees: number[] = [];
  const r = await executer("Reprise", id, async (depot) => {
    const resultat = await reprendreOffre(
      { depot, appelIa: appelIaOuNull(), recupererAvisParIdweb: (n) => recupererAvisParIdweb(n) },
      { idweb: id },
    );
    reglesContestees = resultat.reglesContestees ?? [];
    return resultat;
  });
  revalidatePath("/ecartees");
  revalidatePath("/a-decider");
  if (!r.ok || reglesContestees.length === 0) return r;
  if (!peutAdministrer(utilisateur.role)) return { ...r, reglesContestees };

  let reglesADesactiver: { id: number; texte: string }[] = [];
  try {
    reglesADesactiver = await textesDesRegles(clientAdmin(), reglesContestees);
  } catch (e) {
    // La reprise est faite : sans les textes, l'administrateur garde le message et la fiche contexte.
    console.error(`Reprise de l'offre ${id} : lecture des règles contestées impossible.`, e);
  }
  return {
    ok: true,
    message: messageRepriseAdministrateur(r.message, reglesContestees),
    reglesContestees,
    reglesADesactiver,
  };
}

/** Désactive une règle apprise (administrateur seulement) : elle ne sert plus au tri. */
export async function actionDesactiverRegle(idRegle: number): Promise<ResultatAction> {
  await exigerRole("administrateur");
  const id = idNumeriqueValide(idRegle);
  if (id === null) return { ok: false, message: "Numéro de règle invalide." };
  try {
    if (!(await desactiverRegle(clientAdmin(), id))) return { ok: false, message: `La règle n° ${id} n'existe plus.` };
  } catch (e) {
    console.error(`Désactivation de la règle n° ${id} : échec imprévu.`, e);
    return { ok: false, message: "La règle n'a pas pu être désactivée. Réessayez dans un instant." };
  }
  revalidatePath("/ecartees");
  revalidatePath("/admin/fiche-contexte");
  return { ok: true, message: `Règle n° ${id} désactivée : elle ne sert plus au tri.` };
}
