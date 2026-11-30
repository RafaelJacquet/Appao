/** Fiche contexte : socle et lecture de la page d'administration (clé de service, après `exigerRole("administrateur")`). */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Utilisateur } from "@/lib/auth/droits";
import type { ResultatAction } from "@/lib/circuit/decision";
import { creerDepotSupabase } from "@/lib/circuit/depot-supabase";
import { assemblerFiche, type DecisionRecente } from "@/lib/ia/fiche-contexte";
import { refusSiPasAdministrateur, verifier } from "./commun";

/** Le socle est envoyé à chaque appel à l'IA : on le garde raisonnable. */
export const SOCLE_MAX = 20_000;

/** Enregistre le socle rédigé par l'administrateur ; il n'est plus « provisoire ». */
export async function enregistrerSocle(client: SupabaseClient, u: Utilisateur, contenu: string): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  const propre = typeof contenu === "string" ? contenu.trim() : "";
  if (propre === "") return { ok: false, message: "Le socle ne peut pas être vide." };
  if (propre.length > SOCLE_MAX) return { ok: false, message: `Le socle doit tenir en ${SOCLE_MAX.toLocaleString("fr-FR")} caractères au plus.` };
  const r = await client
    .from("fiche_socle")
    .update({ contenu: propre, provisoire: false, modifie_par: u.id, modifie_le: new Date().toISOString() })
    .eq("id", 1)
    .select("id");
  if ((verifier("enregistrer le socle", r) ?? []).length === 0) throw new Error("Impossible d'enregistrer le socle : la ligne n° 1 est absente.");
  return { ok: true, message: "Socle enregistré." };
}

export type RegleAffichee = {
  id: number;
  texte: string;
  active: boolean;
  contestee: boolean;
  origineIdweb: string | null;
  origineClient: string | null;
  originePhrase: string | null;
  auteur: string | null;
  creeLe: string | null;
};

export type PageFiche = {
  socle: { contenu: string; provisoire: boolean; modifieLe: string | null; modifiePar: string | null };
  regles: RegleAffichee[];
  decisions: DecisionRecente[];
  texteIa: string;
};

/** Noms des comptes, par identifiant (la RLS ne laisse lire que son propre profil : clé de service). */
async function noms(client: SupabaseClient, ids: (string | null)[]): Promise<Map<string, string>> {
  const uniques = [...new Set(ids.filter((id): id is string => !!id))];
  if (uniques.length === 0) return new Map();
  const lignes = verifier("lire les noms des comptes", await client.from("profils").select("id, nom").in("id", uniques)) ?? [];
  return new Map(lignes.map((l) => [l.id as string, l.nom as string]));
}

/** Tout ce que la page « Fiche contexte » affiche ; les règles contestées en tête, puis les plus récentes. */
export async function lirePageFiche(client: SupabaseClient): Promise<PageFiche> {
  const [socle, regles, fiche] = await Promise.all([
    client.from("fiche_socle").select("contenu, provisoire, modifie_par, modifie_le").eq("id", 1).single(),
    client.from("regles_apprises").select("*").order("contestee", { ascending: false }).order("id", { ascending: false }).limit(1000),
    creerDepotSupabase(client).lireFiche(),
  ]);
  const s = verifier("lire le socle", socle);
  if (!s) throw new Error("Impossible de lire le socle : la ligne n° 1 est absente.");
  const lignes = verifier("lire les règles", regles) ?? [];
  const auteurs = await noms(client, [s.modifie_par as string | null, ...lignes.map((l) => l.cree_par as string | null)]);

  return {
    socle: {
      contenu: s.contenu as string,
      provisoire: s.provisoire as boolean,
      modifieLe: (s.modifie_le as string | null) ?? null,
      modifiePar: s.modifie_par ? (auteurs.get(s.modifie_par as string) ?? null) : null,
    },
    regles: lignes.map((l) => ({
      id: Number(l.id),
      texte: l.texte as string,
      active: l.active as boolean,
      contestee: l.contestee as boolean,
      origineIdweb: (l.origine_idweb as string | null) ?? null,
      origineClient: (l.origine_client as string | null) ?? null,
      originePhrase: (l.origine_phrase as string | null) ?? null,
      auteur: l.cree_par ? (auteurs.get(l.cree_par as string) ?? null) : null,
      creeLe: (l.cree_le as string | null) ?? null,
    })),
    decisions: fiche.decisions,
    texteIa: assemblerFiche(fiche),
  };
}
