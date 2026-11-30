import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { clientConnecte, clientService, nettoyer, offreMinimale } from "./aide";

// Attention : ces tests vident `offres`, `offres_ecartees`, `regles_apprises` et `collectes`
// de la base locale (ils ont besoin de tables vides pour vérifier les comptes).

async function viderTout() {
  const s = clientService();
  expect((await s.from("collectes").delete().eq("statut", "en_cours")).error).toBeNull();
  expect((await s.rpc("vider_offres")).error).toBeNull();
}

async function lireTout(table: string) {
  const { data, error } = await clientService().from(table).select("*").order("id");
  expect(error).toBeNull();
  return data;
}

describe("verrou de collecte et vidage", () => {
  beforeEach(viderTout);

  afterAll(async () => {
    await viderTout();
    await nettoyer();
  });

  it("refuse une seconde collecte en cours", async () => {
    const s = clientService();
    expect((await s.from("collectes").insert({ declencheur: "auto" })).error).toBeNull();
    const seconde = await s.from("collectes").insert({ declencheur: "manuel" });
    expect(seconde.error?.code).toBe("23505");
    // Une collecte terminée n'empêche pas d'en lancer une autre.
    expect((await s.from("collectes").update({ statut: "terminee" }).eq("statut", "en_cours")).error).toBeNull();
    expect((await s.from("collectes").insert({ declencheur: "manuel" })).error).toBeNull();
  });

  it("vider_offres conserve comptes, mots-clés et socle", async () => {
    const s = clientService();
    await clientConnecte("administrateur");

    expect((await s.from("offres").insert([offreMinimale("26-1"), offreMinimale("26-2")])).error).toBeNull();
    const regle = await s.from("regles_apprises").insert({ texte: "Pas de travaux de voirie" }).select("id").single();
    expect(regle.error).toBeNull();
    expect(
      (
        await s.from("offres_ecartees").insert([
          { idweb: "26-3", motif: "mots_cles" },
          { idweb: "26-4", motif: "ia", client: "Ville de test", raison: "Hors sujet", regle_id: regle.data?.id, confiance: 90 },
          { idweb: "26-5", motif: "no_go", client: "Département de test", raison: "Travaux" },
        ])
      ).error,
    ).toBeNull();
    expect((await s.from("collectes").insert({ declencheur: "auto", statut: "terminee" })).error).toBeNull();

    const motsAvant = await lireTout("mots_cles");
    const socleAvant = await lireTout("fiche_socle");
    const profilsAvant = await lireTout("profils");
    expect(motsAvant?.length).toBeGreaterThan(0);
    expect(socleAvant?.length).toBe(1);
    expect(profilsAvant?.length).toBeGreaterThan(0);

    expect((await s.rpc("compter_avant_vidage")).data).toEqual({ offres: 2, ecartees: 3, regles: 1, collectes: 1 });
    const { data, error } = await s.rpc("vider_offres");
    expect(error).toBeNull();
    expect(data).toEqual({ offres: 2, ecartees: 3, regles: 1, collectes: 1 });

    for (const table of ["offres", "offres_ecartees", "regles_apprises", "collectes"]) {
      const { count } = await s.from(table).select("*", { count: "exact", head: true });
      expect(count, table).toBe(0);
    }
    expect(await lireTout("mots_cles")).toEqual(motsAvant);
    expect(await lireTout("fiche_socle")).toEqual(socleAvant);
    expect(await lireTout("profils")).toEqual(profilsAvant);
  });

  it("vider_offres refuse pendant une collecte", async () => {
    const s = clientService();
    expect((await s.from("offres").insert(offreMinimale("26-1"))).error).toBeNull();
    expect((await s.from("collectes").insert({ declencheur: "manuel" })).error).toBeNull();
    const { error } = await s.rpc("vider_offres");
    expect(error?.message).toContain("collecte_en_cours");
    // Rien n'a été supprimé.
    const { count } = await s.from("offres").select("*", { count: "exact", head: true });
    expect(count).toBe(1);
  });

  it("une écartée par mots-clés ne peut pas porter de client ni de raison", async () => {
    const s = clientService();
    expect((await s.from("offres_ecartees").insert({ idweb: "26-6", motif: "mots_cles", client: "Ville de test" })).error).not.toBeNull();
    expect((await s.from("offres_ecartees").insert({ idweb: "26-7", motif: "mots_cles", raison: "Hors sujet" })).error).not.toBeNull();
    const regle = await s.from("regles_apprises").insert({ texte: "Règle de test" }).select("id").single();
    expect((await s.from("offres_ecartees").insert({ idweb: "26-8", motif: "mots_cles", regle_id: regle.data?.id })).error).not.toBeNull();
    expect((await s.from("offres_ecartees").insert({ idweb: "26-9", motif: "mots_cles" })).error).toBeNull();
  });
});
