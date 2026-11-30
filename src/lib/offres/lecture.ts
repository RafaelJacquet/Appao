/**
 * Lectures des pages d'offres. Les pages leur passent le client de session (`clientServeur`), soumis à la RLS.
 * Seule exception : les noms des auteurs de décisions, que la RLS ne laisse pas lire (chacun ne lit
 * que son propre profil) ; ils sont lus avec la clé de service, colonnes `id` et `nom` seulement.
 */
import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { ClassementOffre, MotifEcart, Offre } from "@/lib/circuit/types";
import { config } from "@/lib/config";
import { clientAdmin } from "@/lib/supabase/admin";

/** Offre telle que les listes l'affichent (sans l'avis brut ni son texte). */
export type OffreListee = Pick<
  Offre,
  | "idweb"
  | "objet"
  | "client"
  | "dateLimite"
  | "motsTrouves"
  | "classement"
  | "resume"
  | "infosCles"
  | "argumentaire"
  | "confiance"
  | "avisIaDefavorable"
  | "modifiee"
  | "reprise"
  | "decideLe"
> & { decideParNom: string | null };

export type EcartListe = {
  idweb: string;
  motif: MotifEcart;
  client: string | null;
  raison: string | null;
  confiance: number | null;
  ecarteLe: string;
  regle: { id: number; texte: string } | null;
};

/** Motifs listés sur la page « Écartées » (jamais `mots_cles` ni `rectificatif_orphelin`). */
export const MOTIFS_LISTES: MotifEcart[] = ["ia", "no_go", "date_depassee"];

export type FiltreEcartees = "toutes" | "a_verifier" | "ia" | "no_go" | "date_depassee";
export const FILTRES_ECARTEES: FiltreEcartees[] = ["toutes", "a_verifier", "ia", "no_go", "date_depassee"];

export const TAILLE_PAGE_ECARTEES = 50;
const PLAFOND_LIGNES = 1000; // `max_rows` de l'API

const COLONNES_OFFRE =
  "idweb, objet, client, date_limite, mots_trouves, classement, resume, infos_cles, argumentaire, confiance, avis_ia_defavorable, modifiee, reprise, decide_par, decide_le";

type Ligne = Record<string, unknown>;

function verifier<T>(action: string, r: { data: T; error: PostgrestError | null }): T {
  if (r.error) throw new Error(`Lecture impossible : ${action} (${r.error.code ?? "?"} : ${r.error.message}).`);
  return r.data;
}

const iso = (x: unknown): string | null => (x === null || x === undefined ? null : new Date(x as string).toISOString());

/** Seuil sous lequel une confiance est « à vérifier ». */
export function seuilConfiance(): number {
  return config.seuilConfiance;
}

/** Noms des comptes, par identifiant (clé de service, colonnes `id` et `nom` seulement). */
async function nomsDesComptes(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const r = await clientAdmin().from("profils").select("id, nom").in("id", ids);
  const lignes = verifier("lire les noms des comptes", r) ?? [];
  return new Map(lignes.map((l) => [l.id as string, l.nom as string]));
}

/**
 * Offres « à décider » ou « retenues », triées par date limite croissante, sans date en dernier.
 * Le filtre de classement s'applique à l'affichage : les compteurs portent sur toutes les offres.
 */
export async function lireOffres(supabase: SupabaseClient, statut: "a_decider" | "retenue"): Promise<OffreListee[]> {
  const lignes: Ligne[] = [];
  for (let de = 0; ; de += PLAFOND_LIGNES) {
    const r = await supabase
      .from("offres")
      .select(COLONNES_OFFRE)
      .eq("statut", statut)
      .order("date_limite", { ascending: true, nullsFirst: false })
      .order("idweb")
      .range(de, de + PLAFOND_LIGNES - 1);
    const morceau = (verifier("lire les offres", r) ?? []) as Ligne[];
    lignes.push(...morceau);
    if (morceau.length < PLAFOND_LIGNES) break;
  }

  const ids = [...new Set(lignes.map((l) => l.decide_par as string | null).filter((x): x is string => !!x))];
  const noms = await nomsDesComptes(ids);

  return lignes.map((l) => ({
    idweb: l.idweb as string,
    objet: l.objet as string,
    client: (l.client as string | null) ?? null,
    dateLimite: iso(l.date_limite),
    motsTrouves: (l.mots_trouves as string[] | null) ?? [],
    classement: (l.classement as ClassementOffre | null) ?? null,
    resume: (l.resume as string | null) ?? null,
    infosCles: (l.infos_cles as Offre["infosCles"]) ?? null,
    argumentaire: (l.argumentaire as string | null) ?? null,
    confiance: (l.confiance as number | null) ?? null,
    avisIaDefavorable: (l.avis_ia_defavorable as string | null) ?? null,
    modifiee: l.modifiee as boolean,
    reprise: l.reprise as boolean,
    decideLe: iso(l.decide_le),
    decideParNom: l.decide_par ? (noms.get(l.decide_par as string) ?? "Compte supprimé") : null,
  }));
}

export type PageEcartees = {
  ecarts: EcartListe[];
  total: number; // lignes du filtre courant
  page: number; // à partir de 1, ramenée dans les bornes
  nbPages: number;
};

/**
 * Une page d'offres écartées (50 lignes). Les « à vérifier » (confiance sous le seuil) viennent
 * en tête, puis les autres ; chaque groupe du plus récent au plus ancien.
 */
export async function lireEcartees(
  supabase: SupabaseClient,
  filtre: FiltreEcartees,
  pageDemandee: number,
  seuil: number,
): Promise<PageEcartees> {
  const motifs = filtre === "ia" || filtre === "no_go" || filtre === "date_depassee" ? [filtre] : MOTIFS_LISTES;

  const requete = (groupe: "a_verifier" | "autres", avecLignes: { de: number; a: number } | null) => {
    let q = supabase
      .from("offres_ecartees")
      .select("idweb, motif, client, raison, confiance, ecarte_le, regle_id", avecLignes ? { count: "exact" } : { count: "exact", head: true })
      .in("motif", motifs);
    q = groupe === "a_verifier" ? q.lt("confiance", seuil) : q.or(`confiance.is.null,confiance.gte.${seuil}`);
    q = q.order("ecarte_le", { ascending: false }).order("idweb");
    return avecLignes ? q.range(avecLignes.de, avecLignes.a) : q;
  };

  const nbAVerifier = verifierCompte(await requete("a_verifier", null));
  const nbAutres = filtre === "a_verifier" ? 0 : verifierCompte(await requete("autres", null));
  const total = nbAVerifier + nbAutres;
  const nbPages = Math.max(1, Math.ceil(total / TAILLE_PAGE_ECARTEES));
  const page = Math.min(Math.max(1, Math.trunc(pageDemandee) || 1), nbPages);

  const debut = (page - 1) * TAILLE_PAGE_ECARTEES;
  const fin = debut + TAILLE_PAGE_ECARTEES; // exclu
  const lignes: Ligne[] = [];
  if (debut < nbAVerifier) {
    const r = await requete("a_verifier", { de: debut, a: Math.min(fin, nbAVerifier) - 1 });
    lignes.push(...((verifier("lire les offres écartées", r) ?? []) as Ligne[]));
  }
  if (fin > nbAVerifier && nbAutres > 0) {
    const r = await requete("autres", { de: Math.max(0, debut - nbAVerifier), a: fin - nbAVerifier - 1 });
    lignes.push(...((verifier("lire les offres écartées", r) ?? []) as Ligne[]));
  }

  const idsRegles = [...new Set(lignes.map((l) => l.regle_id).filter((x) => x !== null && x !== undefined).map(Number))];
  const regles = new Map<number, string>();
  if (idsRegles.length > 0) {
    const r = await supabase.from("regles_apprises").select("id, texte").in("id", idsRegles);
    for (const l of verifier("lire les règles", r) ?? []) regles.set(Number(l.id), l.texte as string);
  }

  // Un NO-GO n'applique pas de règle : il en produit une, retrouvée par son numéro d'origine.
  // Après une reprise suivie d'un nouveau NO-GO, la plus récente est celle de ce NO-GO.
  const idsNoGo = lignes.filter((l) => l.motif === "no_go").map((l) => l.idweb as string);
  const nees = new Map<string, number>();
  if (idsNoGo.length > 0) {
    const r = await supabase.from("regles_apprises").select("id, texte, origine_idweb").in("origine_idweb", idsNoGo).order("id");
    for (const l of verifier("lire les règles nées des NO-GO", r) ?? []) {
      regles.set(Number(l.id), l.texte as string);
      nees.set(l.origine_idweb as string, Number(l.id));
    }
  }

  const ecarts = lignes.map((l) => {
    const regleId =
      l.motif === "no_go"
        ? (nees.get(l.idweb as string) ?? null)
        : l.regle_id === null || l.regle_id === undefined
          ? null
          : Number(l.regle_id);
    return {
      idweb: l.idweb as string,
      motif: l.motif as MotifEcart,
      client: (l.client as string | null) ?? null,
      raison: (l.raison as string | null) ?? null,
      confiance: (l.confiance as number | null) ?? null,
      ecarteLe: iso(l.ecarte_le) as string,
      regle: regleId !== null && regles.has(regleId) ? { id: regleId, texte: regles.get(regleId) as string } : null,
    };
  });
  return { ecarts, total, page, nbPages };
}

function verifierCompte(r: { count: number | null; error: PostgrestError | null }): number {
  if (r.error) throw new Error(`Lecture impossible : compter les offres écartées (${r.error.code ?? "?"} : ${r.error.message}).`);
  return r.count ?? 0;
}

/** Nombre d'écarts listés par filtre, pour les libellés des filtres. */
export async function compterEcartees(supabase: SupabaseClient, seuil: number): Promise<Record<FiltreEcartees, number>> {
  const compte = async (f: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => verifierCompte(await f(base()));
  const base = () => supabase.from("offres_ecartees").select("idweb", { count: "exact", head: true }).in("motif", MOTIFS_LISTES);
  const [toutes, aVerifier, ia, noGo, dateDepassee] = await Promise.all([
    compte((q) => q),
    compte((q) => q.lt("confiance", seuil)),
    compte((q) => q.eq("motif", "ia")),
    compte((q) => q.eq("motif", "no_go")),
    compte((q) => q.eq("motif", "date_depassee")),
  ]);
  return { toutes, a_verifier: aVerifier, ia, no_go: noGo, date_depassee: dateDepassee };
}

/** Nombre d'offres en attente du tri par l'IA (gardées par les mots-clés, pas encore classées). */
export async function compterEnAttenteTri(supabase: SupabaseClient): Promise<number> {
  const r = await supabase.from("offres").select("idweb", { count: "exact", head: true }).eq("statut", "en_attente_tri");
  if (r.error) throw new Error(`Lecture impossible : compter les offres en attente de tri (${r.error.code ?? "?"} : ${r.error.message}).`);
  return r.count ?? 0;
}
