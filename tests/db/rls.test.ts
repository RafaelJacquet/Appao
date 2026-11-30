import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clientAnonyme, clientConnecte, clientService, nettoyer, offreMinimale, type Role } from "./aide";

const OFFRE_VISIBLE = "test-rls-visible";

async function attendreAucuneEcriture(c: SupabaseClient) {
  expect((await c.from("offres").select("idweb")).error).toBeNull();
  expect((await c.from("offres").insert(offreMinimale("26-1"))).error).not.toBeNull();
  expect((await c.from("mots_cles").update({ actif: false }).eq("id", 1).select()).data).toEqual([]);
  expect((await c.from("offres").update({ objet: "modifiée" }).eq("idweb", OFFRE_VISIBLE).select()).data).toEqual([]);
  expect((await c.from("offres").delete().eq("idweb", OFFRE_VISIBLE).select()).data).toEqual([]);
}

describe("droits d'accès (RLS)", () => {
  beforeAll(async () => {
    // Une offre présente, pour vérifier qu'un « [] » vient bien de la RLS et non d'une table vide.
    const { error } = await clientService().from("offres").upsert(offreMinimale(OFFRE_VISIBLE));
    expect(error).toBeNull();
  });

  afterEach(async () => {
    await nettoyer();
  });

  afterAll(async () => {
    await clientService().from("offres").delete().in("idweb", [OFFRE_VISIBLE, "26-1"]);
  });

  it("un lecteur lit les offres mais ne peut ni insérer ni modifier", async () => {
    const c = await clientConnecte("lecteur");
    expect((await c.from("offres").select("idweb")).data).toContainEqual({ idweb: OFFRE_VISIBLE });
    await attendreAucuneEcriture(c);
  });

  it("un validateur n'écrit pas non plus directement", async () => {
    const c = await clientConnecte("validateur");
    await attendreAucuneEcriture(c);
  });

  it("un administrateur n'écrit pas non plus directement", async () => {
    const c = await clientConnecte("administrateur");
    await attendreAucuneEcriture(c);
    // Le mot-clé n° 1 du seed n'a pas bougé.
    const { data } = await clientService().from("mots_cles").select("actif").eq("id", 1).single();
    expect(data).toEqual({ actif: true });
  });

  it("un compte connecté lit son profil et seulement le sien", async () => {
    const autre = await clientConnecte("administrateur");
    const c = await clientConnecte("lecteur");
    const { data: moi } = await c.auth.getUser();
    const { data } = await c.from("profils").select("id, role");
    expect(data).toEqual([{ id: moi.user?.id, role: "lecteur" }]);
    expect(autre).toBeDefined();
  });

  it("un compte désactivé ne lit plus rien", async () => {
    const c = await clientConnecte("validateur");
    expect((await c.from("offres").select("idweb")).data).not.toEqual([]);
    const { data: moi } = await c.auth.getUser();
    const { error } = await clientService().from("profils").update({ actif: false }).eq("id", moi.user?.id);
    expect(error).toBeNull();
    for (const table of ["offres", "mots_cles", "fiche_socle", "regles_apprises", "offres_ecartees", "collectes"]) {
      const lecture = await c.from(table).select("*");
      expect(lecture.error).toBeNull();
      expect(lecture.data, table).toEqual([]);
    }
  });

  it("un visiteur non connecté ne lit rien", async () => {
    const c = clientAnonyme();
    for (const table of ["offres", "mots_cles", "fiche_socle", "profils", "regles_apprises", "offres_ecartees", "collectes"]) {
      const lecture = await c.from(table).select("*");
      expect(lecture.data ?? [], table).toEqual([]);
    }
    expect((await c.from("offres").insert(offreMinimale("26-1"))).error).not.toBeNull();
  });

  it("personne d'autre que service_role n'appelle vider_offres", async () => {
    const roles: Role[] = ["administrateur", "validateur", "lecteur"];
    for (const role of roles) {
      const c = await clientConnecte(role);
      expect((await c.rpc("vider_offres")).error, role).not.toBeNull();
      expect((await c.rpc("compter_avant_vidage")).error, role).not.toBeNull();
    }
    expect((await clientAnonyme().rpc("vider_offres")).error).not.toBeNull();
    // L'offre est toujours là.
    const { data } = await clientService().from("offres").select("idweb").eq("idweb", OFFRE_VISIBLE);
    expect(data).toEqual([{ idweb: OFFRE_VISIBLE }]);
  });
});
