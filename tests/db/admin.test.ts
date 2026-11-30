import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { basculerCompte, changerRole, creerCompte } from "@/lib/admin/comptes";
import { preparerCollecteManuelle } from "@/lib/admin/collecte";
import { enregistrerSocle } from "@/lib/admin/fiche";
import { ajouterMots } from "@/lib/admin/mots-cles";
import { supprimerRegle } from "@/lib/admin/regles";
import { viderOffres } from "@/lib/admin/vidage";
import type { Role, Utilisateur } from "@/lib/auth/droits";
import { creerDepotSupabase } from "@/lib/circuit/depot-supabase";
import { clientAnonyme, clientConnecte, clientService, nettoyer, offreMinimale } from "./aide";

// Attention : ces tests vident `offres`, `offres_ecartees`, `regles_apprises` et `collectes`
// de la base locale. Comptes, mots-clés et socle sont remis dans leur état d'origine.

async function viderTout() {
  const s = clientService();
  expect((await s.from("collectes").delete().eq("statut", "en_cours")).error).toBeNull();
  expect((await s.rpc("vider_offres")).error).toBeNull();
}

async function compter(table: string): Promise<number> {
  const { count, error } = await clientService().from(table).select("*", { count: "exact", head: true });
  expect(error).toBeNull();
  return count ?? 0;
}

/** Compte de test connecté, avec l'utilisateur tel que la garde le rend. */
async function compte(role: Role): Promise<{ client: SupabaseClient; utilisateur: Utilisateur }> {
  const client = await clientConnecte(role);
  const { data } = await client.auth.getUser();
  const id = data.user?.id as string;
  return { client, utilisateur: { id, email: data.user?.email as string, nom: `Test ${role}`, role } };
}

async function profil(id: string) {
  const { data, error } = await clientService().from("profils").select("role, actif").eq("id", id).single();
  expect(error).toBeNull();
  return data;
}

let socleAvant: { contenu: string; provisoire: boolean; modifie_par: string | null; modifie_le: string | null };
const comptesCrees: string[] = [];
const motsAjoutes: string[] = [];

beforeAll(async () => {
  const { data, error } = await clientService().from("fiche_socle").select("contenu, provisoire, modifie_par, modifie_le").eq("id", 1).single();
  expect(error).toBeNull();
  socleAvant = data as typeof socleAvant;
});

beforeEach(viderTout);

afterAll(async () => {
  const s = clientService();
  await s.from("fiche_socle").update(socleAvant).eq("id", 1);
  if (motsAjoutes.length > 0) await s.from("mots_cles").delete().in("mot_normalise", motsAjoutes);
  for (const id of comptesCrees) await s.auth.admin.deleteUser(id);
  await viderTout();
  await nettoyer();
});

describe("vider les offres", () => {
  it("actionVider refuse une confirmation inexacte", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    expect((await s.from("offres").insert(offreMinimale("26-1"))).error).toBeNull();
    expect((await s.from("offres_ecartees").insert({ idweb: "26-2", motif: "mots_cles" })).error).toBeNull();

    for (const saisie of ["reinitialiser", "RÉINITIALISER ", " RÉINITIALISER", "Réinitialiser", "REINITIALISER", ""]) {
      expect(await viderOffres(s, admin, saisie)).toEqual({
        ok: false,
        message: "Tapez exactement RÉINITIALISER pour confirmer.",
      });
    }
    expect(await compter("offres")).toBe(1);
    expect(await compter("offres_ecartees")).toBe(1);

    const r = await viderOffres(s, admin, "RÉINITIALISER");
    expect(r).toEqual({
      ok: true,
      message: "Offres vidées. Supprimés : 1 offre, 1 offre écartée, 0 règle apprise, 0 collecte.",
      supprime: { offres: 1, ecartees: 1, regles: 0, collectes: 0 },
    });
    expect(await compter("offres")).toBe(0);
    expect(await compter("offres_ecartees")).toBe(0);
  });

  it("actionVider refuse à un validateur", async () => {
    const s = clientService();
    const { utilisateur: validateur } = await compte("validateur");
    expect((await s.from("offres").insert(offreMinimale("26-1"))).error).toBeNull();
    expect(await viderOffres(s, validateur, "RÉINITIALISER")).toEqual({ ok: false, message: "Action réservée à l'administrateur." });
    expect(await compter("offres")).toBe(1);
  });

  it("refuse pendant une collecte, avec un message clair", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    expect((await s.from("offres").insert(offreMinimale("26-1"))).error).toBeNull();
    expect((await s.from("collectes").insert({ declencheur: "auto" })).error).toBeNull();
    expect(await viderOffres(s, admin, "RÉINITIALISER")).toEqual({
      ok: false,
      message: "Une collecte est en cours. Réessayez quand elle sera terminée.",
    });
    expect(await compter("offres")).toBe(1);
  });
});

describe("comptes", () => {
  it("un administrateur ne peut ni se rétrograder ni se désactiver", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");

    expect(await changerRole(s, admin, admin.id, "validateur")).toEqual({
      ok: false,
      message: "Vous ne pouvez pas vous retirer le rôle administrateur.",
    });
    expect(await basculerCompte(s, admin, admin.id)).toEqual({ ok: false, message: "Vous ne pouvez pas désactiver votre propre compte." });
    expect(await profil(admin.id)).toEqual({ role: "administrateur", actif: true });
  });

  it("désactiver un compte lui retire l'accès en lecture", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    const { client, utilisateur: validateur } = await compte("validateur");
    expect((await s.from("offres").insert(offreMinimale("26-1"))).error).toBeNull();
    expect((await client.from("offres").select("idweb")).data).toEqual([{ idweb: "26-1" }]);

    expect(await basculerCompte(s, admin, validateur.id)).toEqual({ ok: true, message: "Compte de Test validateur désactivé." });
    expect(await profil(validateur.id)).toEqual({ role: "validateur", actif: false });
    expect((await client.from("offres").select("idweb")).data).toEqual([]);

    expect(await basculerCompte(s, admin, validateur.id)).toEqual({ ok: true, message: "Compte de Test validateur réactivé." });
    expect((await client.from("offres").select("idweb")).data).toEqual([{ idweb: "26-1" }]);
  });

  it("change le rôle d'un autre compte", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    const { utilisateur: lecteur } = await compte("lecteur");
    expect(await changerRole(s, admin, lecteur.id, "validateur")).toEqual({ ok: true, message: "Nouveau rôle de Test lecteur : Validateur." });
    expect(await profil(lecteur.id)).toEqual({ role: "validateur", actif: true });
    expect(await changerRole(s, admin, lecteur.id, "chef" as Role)).toEqual({ ok: false, message: "Rôle inconnu." });
  });

  it("crée un compte qui peut se connecter, et refuse un mot de passe trop court ou une adresse déjà prise", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    const email = `cree-${randomUUID()}@appao.test`;

    expect(await creerCompte(s, admin, { email, nom: "Nouvelle", role: "validateur", motDePasse: "court" })).toEqual({
      ok: false,
      message: "Le mot de passe initial doit faire au moins 12 caractères.",
    });
    const r = await creerCompte(s, admin, { email: ` ${email.toUpperCase()} `, nom: " Nouvelle Experte ", role: "validateur", motDePasse: "mot-de-passe-initial" });
    expect(r).toEqual({ ok: true, message: `Compte créé pour Nouvelle Experte (${email}), rôle : Validateur.` });

    const { data: ligne } = await s.from("profils").select("id, email, nom, role, actif").eq("email", email).single();
    comptesCrees.push(ligne?.id as string);
    expect(ligne).toMatchObject({ email, nom: "Nouvelle Experte", role: "validateur", actif: true });
    const connexion = await clientAnonyme().auth.signInWithPassword({ email, password: "mot-de-passe-initial" });
    expect(connexion.error).toBeNull();

    expect(await creerCompte(s, admin, { email, nom: "Doublon", role: "lecteur", motDePasse: "mot-de-passe-initial" })).toEqual({
      ok: false,
      message: "Un compte existe déjà avec cette adresse.",
    });
  });
});

describe("fiche contexte", () => {
  it("enregistrer le socle lève le drapeau provisoire", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    expect((await s.from("fiche_socle").update({ provisoire: true }).eq("id", 1)).error).toBeNull();

    expect(await enregistrerSocle(s, admin, "   ")).toEqual({ ok: false, message: "Le socle ne peut pas être vide." });
    expect(await enregistrerSocle(s, admin, "FrenchFlair fait du conseil RSE.\n")).toEqual({ ok: true, message: "Socle enregistré." });
    const { data } = await s.from("fiche_socle").select("contenu, provisoire, modifie_par, modifie_le").eq("id", 1).single();
    expect(data).toMatchObject({ contenu: "FrenchFlair fait du conseil RSE.", provisoire: false, modifie_par: admin.id });
    expect(data?.modifie_le).not.toBeNull();
  });

  it("supprimer une règle conserve les offres écartées par elle, sans règle", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    const regle = await s.from("regles_apprises").insert({ texte: "Écarter les travaux de voirie." }).select("id").single();
    expect(regle.error).toBeNull();
    const id = Number(regle.data?.id);
    expect(
      (await s.from("offres_ecartees").insert({ idweb: "26-4", motif: "ia", client: "Ville de test", raison: "Voirie", regle_id: id })).error,
    ).toBeNull();

    expect(await supprimerRegle(s, admin, id)).toEqual({ ok: true, message: `Règle n° ${id} supprimée.` });
    expect(await compter("regles_apprises")).toBe(0);
    const { data } = await s.from("offres_ecartees").select("idweb, motif, client, raison, regle_id").eq("idweb", "26-4").single();
    expect(data).toEqual({ idweb: "26-4", motif: "ia", client: "Ville de test", raison: "Voirie", regle_id: null });
    expect(await supprimerRegle(s, admin, id)).toEqual({ ok: false, message: `La règle n° ${id} n'existe plus.` });
  });
});

describe("mots-clés", () => {
  it("ajoute les mots nouveaux avec leur forme normalisée et signale les doublons sans les insérer", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    const suffixe = randomUUID().slice(0, 8);
    const nouveau = `Essai Éducatif ${suffixe}`;
    const normalise = `essai educatif ${suffixe}`;
    motsAjoutes.push(normalise);
    const avant = await compter("mots_cles");

    const r = await ajouterMots(s, admin, `${nouveau}, handicap, ESSAI educatif ${suffixe}; x; --`);
    expect(r).toEqual({
      ok: true,
      message: `1 mot ajouté. Déjà présents : handicap, ESSAI educatif ${suffixe}. Ignoré (2 à 60 caractères) : x. Ignoré (aucun caractère utilisable) : --.`,
    });
    expect(await compter("mots_cles")).toBe(avant + 1);
    const { data } = await s.from("mots_cles").select("mot, mot_normalise, actif").eq("mot_normalise", normalise).single();
    expect(data).toEqual({ mot: nouveau, mot_normalise: normalise, actif: true });
  });
});

describe("collecte manuelle", () => {
  it("refuse pendant une autre collecte, sinon ouvre puis ferme sa propre collecte", async () => {
    const s = clientService();
    const { utilisateur: admin } = await compte("administrateur");
    const depot = creerDepotSupabase(s);
    expect((await s.from("collectes").insert({ declencheur: "auto" })).error).toBeNull();
    expect(await preparerCollecteManuelle(depot, admin)).toEqual({
      ok: false,
      message: "Une collecte est déjà en cours. Attendez sa fin pour en lancer une autre.",
    });
    expect(await compter("collectes")).toBe(1);

    expect((await s.from("collectes").update({ statut: "terminee" }).eq("statut", "en_cours")).error).toBeNull();
    const r = await preparerCollecteManuelle(depot, admin);
    if (!r.ok) throw new Error(r.message);
    const ouverte = await s.from("collectes").select("statut, declencheur, lance_par").eq("id", r.idCollecte).single();
    expect(ouverte.data).toEqual({ statut: "en_cours", declencheur: "manuel", lance_par: admin.id });

    const boamp = { recupererDerniersAvis: async () => [], recupererAvisDepuis: async () => [] };
    expect(await r.executer({ boamp, appelIa: null, maintenant: () => new Date() })).toMatchObject({ ok: true, idCollecte: r.idCollecte });
    const fermee = await s.from("collectes").select("statut").eq("id", r.idCollecte).single();
    expect(fermee.data).toEqual({ statut: "terminee" });
    expect(await compter("collectes")).toBe(2);
  });
});
