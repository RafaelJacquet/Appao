// Lectures des pages d'offres (`src/lib/offres/lecture.ts`) contre la base locale, avec la session d'un lecteur (RLS).
// Attention : vide `offres`, `offres_ecartees`, `regles_apprises` et `collectes` (sauvegarder la base avant, la restaurer après : voir le README).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { compterEcartees, compterEnAttenteTri, lireEcartees, lireOffres, TAILLE_PAGE_ECARTEES } from "@/lib/offres/lecture";
import { clientConnecte, clientService, nettoyer, offreMinimale } from "./aide";

const SEUIL = 60;
const BASE = Date.parse("2026-11-01T08:00:00Z");
/** Horodatage décroissant avec `rang` : rang 0 = le plus récent. */
const le = (rang: number) => new Date(BASE - rang * 3_600_000).toISOString();

type LigneEcart = Record<string, unknown> & { idweb: string };

const A_VERIFIER: LigneEcart[] = [
  // Volontairement plus anciennes que les autres : seules la confiance les met en tête.
  { idweb: "lt-av-2", motif: "ia", client: "C", raison: "r", confiance: 40, ecarte_le: le(200) },
  { idweb: "lt-av-1", motif: "ia", client: "C", raison: "r", confiance: 30, ecarte_le: le(100) },
  { idweb: "lt-av-3", motif: "ia", client: "C", raison: "r", confiance: 59, ecarte_le: le(300) },
];
const AUTRES: LigneEcart[] = Array.from({ length: 52 }, (_, i) => ({
  idweb: `lt-au-${String(i).padStart(2, "0")}`,
  motif: (["ia", "no_go", "date_depassee"] as const)[i % 3],
  client: `Client ${i}`,
  raison: "r",
  // Confiance au seuil (60) : pas « à vérifier ».
  confiance: i % 3 === 0 ? (i === 0 ? 60 : 90) : null,
  ecarte_le: le(i),
}));
const EXCLUS: LigneEcart[] = [
  { idweb: "lt-mc-1", motif: "mots_cles", ecarte_le: le(-5) },
  { idweb: "lt-mc-2", motif: "mots_cles", ecarte_le: le(-4) },
  { idweb: "lt-ro-1", motif: "rectificatif_orphelin", confiance: 10, ecarte_le: le(-3) },
];

let lecteur: SupabaseClient;
let idRegle: number;

beforeAll(async () => {
  const s = clientService();
  expect((await s.from("collectes").delete().eq("statut", "en_cours")).error).toBeNull();
  expect((await s.rpc("vider_offres")).error).toBeNull();
  const regle = await s.from("regles_apprises").insert({ texte: "Règle de test" }).select("id").single();
  expect(regle.error).toBeNull();
  idRegle = Number(regle.data?.id);
  AUTRES[0].regle_id = idRegle;
  const lignes = [...A_VERIFIER, ...AUTRES, ...EXCLUS].map((l) => ({ client: null, raison: null, confiance: null, regle_id: null, ...l }));
  expect((await s.from("offres_ecartees").insert(lignes)).error).toBeNull();
  lecteur = await clientConnecte("lecteur");
});

afterAll(async () => {
  await clientService().rpc("vider_offres");
  await nettoyer();
});

describe("lireEcartees", () => {
  it("met les « à vérifier » en tête, du plus récent au plus ancien, puis les autres", async () => {
    const p = await lireEcartees(lecteur, "toutes", 1, SEUIL);
    expect(p.ecarts).toHaveLength(TAILLE_PAGE_ECARTEES);
    expect(p.ecarts.slice(0, 4).map((e) => e.idweb)).toEqual(["lt-av-1", "lt-av-2", "lt-av-3", "lt-au-00"]);
    expect(p.ecarts[49].idweb).toBe("lt-au-46");
  });

  it("pagine par 50 sans doublon ni oubli, et ne liste jamais les motifs exclus", async () => {
    const p1 = await lireEcartees(lecteur, "toutes", 1, SEUIL);
    const p2 = await lireEcartees(lecteur, "toutes", 2, SEUIL);
    expect([p1.total, p1.nbPages, p2.page]).toEqual([55, 2, 2]);
    expect(p2.ecarts.map((e) => e.idweb)).toEqual(["lt-au-47", "lt-au-48", "lt-au-49", "lt-au-50", "lt-au-51"]);
    const tous = [...p1.ecarts, ...p2.ecarts].map((e) => e.idweb);
    expect(new Set(tous).size).toBe(55);
    expect(tous.filter((id) => id.startsWith("lt-mc") || id.startsWith("lt-ro"))).toEqual([]);
  });

  it("ramène une page hors bornes dans les bornes", async () => {
    expect((await lireEcartees(lecteur, "toutes", 99, SEUIL)).page).toBe(2);
    expect((await lireEcartees(lecteur, "toutes", 0, SEUIL)).page).toBe(1);
    expect((await lireEcartees(lecteur, "toutes", Number.NaN, SEUIL)).page).toBe(1);
  });

  it("filtre « à vérifier » : confiance sous le seuil, motifs exclus écartés", async () => {
    const p = await lireEcartees(lecteur, "a_verifier", 1, SEUIL);
    expect(p.ecarts.map((e) => e.idweb)).toEqual(["lt-av-1", "lt-av-2", "lt-av-3"]);
    expect([p.total, p.nbPages]).toEqual([3, 1]);
  });

  it("filtre par motif", async () => {
    const p = await lireEcartees(lecteur, "no_go", 1, SEUIL);
    expect(p.total).toBe(17);
    expect(p.ecarts.every((e) => e.motif === "no_go")).toBe(true);
  });

  it("joint le texte de la règle appliquée", async () => {
    const p = await lireEcartees(lecteur, "ia", 1, SEUIL);
    expect(p.ecarts.find((e) => e.idweb === "lt-au-00")?.regle).toEqual({ id: idRegle, texte: "Règle de test" });
    expect(p.ecarts.find((e) => e.idweb === "lt-av-1")?.regle).toBeNull();
  });

  it("NO-GO : montre la règle née de ce NO-GO (la plus récente de ce numéro), sinon aucune", async () => {
    const s = clientService();
    const ancienne = await s.from("regles_apprises").insert({ texte: "Règle d'un NO-GO précédent", origine_idweb: "lt-au-01" }).select("id").single();
    const nee = await s.from("regles_apprises").insert({ texte: "Règle née du NO-GO", origine_idweb: "lt-au-01" }).select("id").single();
    expect([ancienne.error, nee.error]).toEqual([null, null]);
    try {
      const p = await lireEcartees(lecteur, "no_go", 1, SEUIL);
      expect(p.ecarts.find((e) => e.idweb === "lt-au-01")?.regle).toEqual({ id: Number(nee.data?.id), texte: "Règle née du NO-GO" });
      expect(p.ecarts.find((e) => e.idweb === "lt-au-04")?.regle).toBeNull();
    } finally {
      await s.from("regles_apprises").delete().in("id", [Number(ancienne.data?.id), Number(nee.data?.id)]);
    }
  });
});

describe("compterEcartees", () => {
  it("compte par filtre, sans les motifs exclus", async () => {
    expect(await compterEcartees(lecteur, SEUIL)).toEqual({ toutes: 55, a_verifier: 3, ia: 21, no_go: 17, date_depassee: 17 });
  });
});

describe("compterEnAttenteTri", () => {
  it("compte les offres en attente du tri par l'IA, et elles seules", async () => {
    const s = clientService();
    const offres = [
      { ...offreMinimale("lt-t-1"), statut: "en_attente_tri" },
      { ...offreMinimale("lt-t-2"), statut: "en_attente_tri" },
    ];
    expect((await s.from("offres").insert(offres)).error).toBeNull();
    try {
      expect(await compterEnAttenteTri(lecteur)).toBe(2);
    } finally {
      await s.from("offres").delete().in("idweb", ["lt-t-1", "lt-t-2"]);
    }
    expect(await compterEnAttenteTri(lecteur)).toBe(0);
  });
});

describe("lireOffres", () => {
  it("trie par date limite croissante, sans date en dernier, et ne mélange pas les statuts", async () => {
    const s = clientService();
    const offres = [
      { ...offreMinimale("lt-o-sans"), date_limite: null },
      { ...offreMinimale("lt-o-loin"), date_limite: "2026-12-20T11:00:00Z" },
      { ...offreMinimale("lt-o-proche"), date_limite: "2026-12-01T11:00:00Z" },
      { ...offreMinimale("lt-o-retenue"), date_limite: "2026-11-30T11:00:00Z", statut: "retenue" },
    ];
    expect((await s.from("offres").insert(offres)).error).toBeNull();
    expect((await lireOffres(lecteur, "a_decider")).map((o) => o.idweb)).toEqual(["lt-o-proche", "lt-o-loin", "lt-o-sans"]);
    expect((await lireOffres(lecteur, "retenue")).map((o) => o.idweb)).toEqual(["lt-o-retenue"]);
  });
});
