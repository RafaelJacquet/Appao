/** Règles apprises : opérations d'administration (clé de service, après `exigerRole("administrateur")`). */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Utilisateur } from "@/lib/auth/droits";
import type { ResultatAction } from "@/lib/circuit/decision";
import { refusSiPasAdministrateur, verifier } from "./commun";

export type RegleCourte = { id: number; texte: string };

/** Désactive une règle apprise (elle ne sert plus au tri). Vrai si la règle existait. */
export async function desactiverRegle(client: SupabaseClient, id: number): Promise<boolean> {
  const r = await client.from("regles_apprises").update({ active: false }).eq("id", id).select("id");
  if (r.error) throw new Error(`Désactivation de la règle n° ${id} impossible (${r.error.code ?? "?"} : ${r.error.message}).`);
  return (r.data ?? []).length > 0;
}

/** Textes des règles demandées, dans l'ordre des identifiants ; une règle disparue est omise. */
export async function textesDesRegles(client: SupabaseClient, ids: number[]): Promise<RegleCourte[]> {
  if (ids.length === 0) return [];
  const r = await client.from("regles_apprises").select("id, texte").in("id", ids);
  if (r.error) throw new Error(`Lecture des règles impossible (${r.error.code ?? "?"} : ${r.error.message}).`);
  const textes = new Map((r.data ?? []).map((l) => [Number(l.id), l.texte as string]));
  return ids.filter((id) => textes.has(id)).map((id) => ({ id, texte: textes.get(id) as string }));
}

/** Longueur maximale d'une règle : une phrase courte, réutilisable. */
const TEXTE_MAX = 500;

/** Modifie le texte d'une règle apprise (elle garde son lien avec la décision d'origine). */
export async function modifierRegle(client: SupabaseClient, u: Utilisateur, id: number, texte: string): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  const propre = typeof texte === "string" ? texte.replace(/\s+/gu, " ").trim() : "";
  if (propre === "") return { ok: false, message: "La règle ne peut pas être vide." };
  if (propre.length > TEXTE_MAX) return { ok: false, message: `La règle doit tenir en ${TEXTE_MAX} caractères au plus.` };
  const r = await client.from("regles_apprises").update({ texte: propre }).eq("id", id).select("id");
  if ((verifier("modifier la règle", r) ?? []).length === 0) return { ok: false, message: `La règle n° ${id} n'existe plus.` };
  return { ok: true, message: `Règle n° ${id} modifiée.` };
}

/** Désactive une règle active, ou réactive une règle désactivée. */
export async function basculerRegle(client: SupabaseClient, u: Utilisateur, id: number): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  const lue = verifier("lire la règle", await client.from("regles_apprises").select("active").eq("id", id).maybeSingle());
  if (!lue) return { ok: false, message: `La règle n° ${id} n'existe plus.` };
  const r = await client.from("regles_apprises").update({ active: !lue.active }).eq("id", id).eq("active", lue.active).select("id");
  if ((verifier("modifier la règle", r) ?? []).length === 0) {
    return { ok: false, message: `La règle n° ${id} vient d'être modifiée. Rechargez la page.` };
  }
  return lue.active
    ? { ok: true, message: `Règle n° ${id} désactivée : elle ne sert plus au tri.` }
    : { ok: true, message: `Règle n° ${id} réactivée : elle sert de nouveau au tri.` };
}

/** Supprime une règle ; les offres qu'elle a écartées restent écartées, sans règle (`on delete set null`). */
export async function supprimerRegle(client: SupabaseClient, u: Utilisateur, id: number): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  const r = await client.from("regles_apprises").delete().eq("id", id).select("id");
  if ((verifier("supprimer la règle", r) ?? []).length === 0) return { ok: false, message: `La règle n° ${id} n'existe plus.` };
  return { ok: true, message: `Règle n° ${id} supprimée.` };
}
