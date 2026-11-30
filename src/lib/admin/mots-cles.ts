/** Banque de mots-clés : analyse de la saisie (pure) et opérations d'administration (clé de service). */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Utilisateur } from "@/lib/auth/droits";
import type { ResultatAction } from "@/lib/circuit/decision";
import { normaliser } from "@/lib/tri/mots-cles";
import { nombre, refusSiPasAdministrateur, verifier } from "./commun";

const LONGUEUR_MIN = 2;
const LONGUEUR_MAX = 60;
/** Saisie plafonnée : quelques centaines de mots à la fois suffisent. */
const SAISIE_MAX = 20_000;

export type AnalyseSaisie = { aAjouter: string[]; doublons: string[]; invalides: string[] };

/**
 * Découpe une saisie (virgule, point-virgule, saut de ligne), nettoie les espaces et trie les mots :
 * à ajouter, doublons (d'un mot existant ou d'un mot déjà saisi, après normalisation), invalides
 * (moins de 2 ou plus de 60 caractères, ou sans lettre ni chiffre). `existants` : formes normalisées.
 */
export function analyserSaisie(saisie: string, existants: string[]): AnalyseSaisie {
  const connus = new Set(existants.map(normaliser));
  const r: AnalyseSaisie = { aAjouter: [], doublons: [], invalides: [] };
  for (const morceau of saisie.split(/[,;\r\n]/)) {
    const mot = morceau.replace(/\s+/gu, " ").trim();
    if (mot === "") continue;
    const forme = normaliser(mot);
    const longueur = [...mot].length;
    if (longueur < LONGUEUR_MIN || longueur > LONGUEUR_MAX || forme.length < LONGUEUR_MIN) {
      r.invalides.push(mot);
    } else if (connus.has(forme)) {
      r.doublons.push(mot);
    } else {
      connus.add(forme);
      r.aAjouter.push(mot);
    }
  }
  return r;
}

export type MotCle = { id: number; mot: string; actif: boolean };

/** Toute la banque, par ordre alphabétique (français, sans tenir compte de la casse ni des accents). */
export async function lireMots(client: SupabaseClient): Promise<MotCle[]> {
  const mots: MotCle[] = [];
  // Lecture par pages : l'API plafonne le nombre de lignes renvoyées.
  for (let de = 0; ; de += 1000) {
    const lignes = verifier("lire les mots-clés", await client.from("mots_cles").select("id, mot, actif").order("id").range(de, de + 999)) ?? [];
    mots.push(...lignes.map((l) => ({ id: Number(l.id), mot: l.mot as string, actif: l.actif as boolean })));
    if (lignes.length < 1000) break;
  }
  return mots.sort((a, b) => a.mot.localeCompare(b.mot, "fr", { sensitivity: "base" }));
}

/** Ajoute les mots d'une saisie ; les doublons et les mots invalides sont signalés, pas insérés. */
export async function ajouterMots(client: SupabaseClient, u: Utilisateur, saisie: string): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  if (typeof saisie !== "string" || saisie.trim() === "") return { ok: false, message: "Saisissez au moins un mot." };
  if (saisie.length > SAISIE_MAX) return { ok: false, message: "Saisie trop longue : ajoutez les mots en plusieurs fois." };

  const existants = (await lireMots(client)).map((m) => normaliser(m.mot));
  const { aAjouter, doublons, invalides } = analyserSaisie(saisie, existants);

  let ajoutes: string[] = [];
  if (aAjouter.length > 0) {
    // Un mot ajouté entre-temps par un autre onglet est ignoré par la contrainte d'unicité.
    const r = await client
      .from("mots_cles")
      .upsert(
        aAjouter.map((mot) => ({ mot, mot_normalise: normaliser(mot) })),
        { onConflict: "mot_normalise", ignoreDuplicates: true },
      )
      .select("mot");
    ajoutes = (verifier("ajouter les mots-clés", r) ?? []).map((l) => l.mot as string);
    const inseres = new Set(ajoutes);
    doublons.push(...aAjouter.filter((m) => !inseres.has(m)));
  }

  const phrases = [ajoutes.length === 0 ? "Aucun mot ajouté." : `${nombre(ajoutes.length, "mot ajouté", "mots ajoutés")}.`];
  if (doublons.length > 0) phrases.push(`${doublons.length > 1 ? "Déjà présents" : "Déjà présent"} : ${doublons.join(", ")}.`);
  // Deux causes distinctes : longueur, ou aucune lettre ni chiffre (« -- », « ... »).
  const sansCaractere = invalides.filter((m) => normaliser(m) === "");
  const horsLongueur = invalides.filter((m) => normaliser(m) !== "");
  if (horsLongueur.length > 0) phrases.push(`${horsLongueur.length > 1 ? "Ignorés" : "Ignoré"} (2 à 60 caractères) : ${horsLongueur.join(", ")}.`);
  if (sansCaractere.length > 0) {
    phrases.push(`${sansCaractere.length > 1 ? "Ignorés" : "Ignoré"} (aucun caractère utilisable) : ${sansCaractere.join(", ")}.`);
  }
  return { ok: ajoutes.length > 0, message: phrases.join(" ") };
}

/** Active ou désactive un mot. */
export async function basculerMot(client: SupabaseClient, u: Utilisateur, id: number): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  const lu = verifier("lire le mot-clé", await client.from("mots_cles").select("mot, actif").eq("id", id).maybeSingle());
  if (!lu) return { ok: false, message: "Ce mot n'existe plus." };
  // Conditionnel à l'état lu : deux clics simultanés ne s'annulent pas en silence.
  const r = await client.from("mots_cles").update({ actif: !lu.actif }).eq("id", id).eq("actif", lu.actif).select("id");
  if ((verifier("modifier le mot-clé", r) ?? []).length === 0) return { ok: false, message: "Ce mot vient d'être modifié. Rechargez la page." };
  return { ok: true, message: lu.actif ? `« ${lu.mot} » désactivé.` : `« ${lu.mot} » réactivé.` };
}

/** Supprime un mot de la banque. */
export async function supprimerMot(client: SupabaseClient, u: Utilisateur, id: number): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  const r = await client.from("mots_cles").delete().eq("id", id).select("mot");
  const lignes = verifier("supprimer le mot-clé", r) ?? [];
  if (lignes.length === 0) return { ok: false, message: "Ce mot n'existe plus." };
  return { ok: true, message: `« ${lignes[0].mot} » supprimé.` };
}
