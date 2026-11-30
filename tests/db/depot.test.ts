import { describe, expect, it } from "vitest";
import { creerDepotSupabase } from "@/lib/circuit/depot-supabase";
import type { BilanCollecte } from "@/lib/circuit/types";
import { clientAnonyme, clientService } from "./aide";
import { contratDepot, offreTest } from "./contrat-depot";

// Attention : ces tests vident `offres`, `offres_ecartees`, `regles_apprises` et `collectes`
// de la base locale. Comptes, socle et mots-clés sont conservés (les mots-clés de test sont retirés).

const PREFIXE_MOTS = "zz contrat depot";

async function viderTout() {
  const s = clientService();
  expect((await s.from("collectes").delete().eq("statut", "en_cours")).error).toBeNull();
  expect((await s.rpc("vider_offres")).error).toBeNull();
  expect((await s.from("mots_cles").delete().like("mot_normalise", `${PREFIXE_MOTS}%`)).error).toBeNull();
}

function verifier<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

function verifierLigne<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  const ligne = verifier(r);
  if (ligne === null || ligne === undefined) throw new Error("Aucune ligne.");
  return ligne;
}

contratDepot("Supabase", async () => {
  await viderTout();
  const s = clientService();
  return {
    depot: creerDepotSupabase(s),
    async reculerActivite(id, minutes) {
      const date = new Date(Date.now() - minutes * 60_000).toISOString();
      verifier(await s.from("collectes").update({ derniere_activite: date }).eq("id", id));
    },
    async poserEcarteLe(idweb, horodatage) {
      verifier(await s.from("offres_ecartees").update({ ecarte_le: horodatage }).eq("idweb", idweb));
    },
    async lireCollecte(id) {
      const c = verifier(await s.from("collectes").select("*").eq("id", id).maybeSingle());
      if (!c) return null;
      const bilan: BilanCollecte = {
        nbRecus: c.nb_recus,
        nbNouveaux: c.nb_nouveaux,
        nbEcartesMots: c.nb_ecartes_mots,
        nbEcartesIa: c.nb_ecartes_ia,
        nbRetenus: c.nb_retenus,
        nbEnAttente: c.nb_en_attente,
        nbRectificatifs: c.nb_rectificatifs,
        iaAppels: c.ia_appels,
        iaJetonsEntree: c.ia_jetons_entree,
        iaJetonsSortie: c.ia_jetons_sortie,
        iaJetonsCacheLus: c.ia_jetons_cache_lus,
        iaJetonsCacheEcrits: c.ia_jetons_cache_ecrits,
        coutUsd: c.cout_usd,
        coutPartiel: c.cout_partiel,
      };
      return { statut: c.statut, erreur: c.erreur, bilan, fermee: c.fin !== null };
    },
    async lireAvertissement(id) {
      return verifier(await s.from("collectes").select("avertissement").eq("id", id).single())?.avertissement ?? null;
    },
    async lireRegle(id) {
      return verifier(await s.from("regles_apprises").select("active, contestee").eq("id", id).maybeSingle());
    },
    async desactiverRegle(id) {
      verifier(await s.from("regles_apprises").update({ active: false }).eq("id", id));
    },
    async contesterRegle(id) {
      verifier(await s.from("regles_apprises").update({ contestee: true }).eq("id", id));
    },
    async poserDebut(id, horodatage) {
      verifier(await s.from("collectes").update({ debut: horodatage }).eq("id", id));
    },
    async ajouterMotCle(mot, actif) {
      verifier(await s.from("mots_cles").insert({ mot, mot_normalise: mot, actif }));
    },
    async socle() {
      return verifierLigne(await s.from("fiche_socle").select("contenu").eq("id", 1).single()).contenu;
    },
    fermer: viderTout,
  };
});

describe("dépôt Supabase : stockage", () => {
  it("une date de parution vide est enregistrée null, et maj_le est renseigné à chaque écriture", async () => {
    await viderTout();
    const s = clientService();
    const depot = creerDepotSupabase(s);
    await depot.enregistrerOffre(offreTest("26-000001", { dateParution: "" }));
    const avant = verifierLigne(await s.from("offres").select("date_parution, maj_le").eq("idweb", "26-000001").single());
    expect(avant.date_parution).toBeNull();
    expect(avant.maj_le).not.toBeNull();

    verifier(await s.from("offres").update({ maj_le: "2026-01-01T00:00:00Z" }).eq("idweb", "26-000001"));
    expect(await depot.majContenuSiStatut("26-000001", "a_decider", { resume: "Nouveau." })).toBe(true);
    const apres = verifierLigne(await s.from("offres").select("maj_le").eq("idweb", "26-000001").single());
    expect(Date.parse(apres.maj_le)).toBeGreaterThan(Date.parse("2026-11-01T00:00:00Z"));
    await viderTout();
  });

  it("les fonctions du dépôt sont refusées aux visiteurs", async () => {
    const anonyme = clientAnonyme();
    for (const [fonction, args] of [
      ["ecarter_offre", { p_idweb: "26-000001", p_motif: "mots_cles" }],
      ["liberer_verrous_perimes", { p_avant: new Date().toISOString() }],
      ["idweb_connus", { p_idwebs: ["26-000001"] }],
      ["decisions_recentes", { p_limite: 30 }],
    ] as const) {
      const { error } = await anonyme.rpc(fonction, args);
      expect(error, fonction).not.toBeNull();
    }
  });
});
