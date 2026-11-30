// Compteurs du tableau de bord (`src/lib/offres/compteurs.ts`) contre la base locale, avec la session d'un lecteur (RLS).
// Attention : vide `offres`, `offres_ecartees`, `regles_apprises` et `collectes` (sauvegarder la base avant, la restaurer après : voir le README).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lireCompteurs } from "@/lib/offres/compteurs";
import { clientConnecte, clientService, nettoyer, offreMinimale } from "./aide";

const MAINTENANT = Date.parse("2026-11-27T08:00:00Z");
const ilYa = (jours: number, heures = 0) => new Date(MAINTENANT - jours * 86_400_000 - heures * 3_600_000).toISOString();
const DEPUIS = new Date(MAINTENANT - 30 * 86_400_000);

let lecteur: SupabaseClient;

beforeAll(async () => {
  const s = clientService();
  expect((await s.from("collectes").delete().eq("statut", "en_cours")).error).toBeNull();
  expect((await s.rpc("vider_offres")).error).toBeNull();

  const collectes = [
    // Deux collectes dans la période.
    { declencheur: "auto", statut: "terminee", debut: ilYa(2, 1), fin: ilYa(2), nb_recus: 40, nb_nouveaux: 38, nb_ecartes_mots: 30, nb_ecartes_ia: 6 },
    { declencheur: "manuel", statut: "terminee", debut: ilYa(1, 1), fin: ilYa(1), nb_recus: 20, nb_nouveaux: 20, nb_ecartes_mots: 15, nb_ecartes_ia: 2 },
    // Une collecte hors période : ne compte pas.
    // Une échouée dans la période : comptée, signalée. Une en cours : exclue des sommes.
    { declencheur: "auto", statut: "echouee", debut: ilYa(3, 1), fin: ilYa(3), nb_recus: 10, nb_nouveaux: 10, nb_ecartes_mots: 5, nb_ecartes_ia: 1 },
    { declencheur: "auto", statut: "en_cours", debut: ilYa(0, 1), nb_recus: 7, nb_nouveaux: 7, nb_ecartes_mots: 7, nb_ecartes_ia: 0 },
    // Pile sur la borne : `debut >= depuis` l'inclut.
    { declencheur: "auto", statut: "terminee", debut: DEPUIS.toISOString(), fin: ilYa(29), nb_recus: 1, nb_nouveaux: 1, nb_ecartes_mots: 1, nb_ecartes_ia: 0 },
    { declencheur: "auto", statut: "terminee", debut: ilYa(45, 1), fin: ilYa(45), nb_recus: 100, nb_nouveaux: 100, nb_ecartes_mots: 90, nb_ecartes_ia: 5 },
  ];
  expect((await s.from("collectes").insert(collectes)).error).toBeNull();

  const offres = [
    { ...offreMinimale("cp-ad-1"), statut: "a_decider" },
    { ...offreMinimale("cp-ad-2"), statut: "a_decider" },
    { ...offreMinimale("cp-at-1"), statut: "en_attente_tri" },
    { ...offreMinimale("cp-re-1"), statut: "retenue", decide_le: ilYa(3) }, // GO dans la période
    { ...offreMinimale("cp-re-2"), statut: "retenue", decide_le: ilYa(50) }, // GO hors période
  ];
  expect((await s.from("offres").insert(offres)).error).toBeNull();

  const ecarts = [
    { idweb: "cp-ec-1", motif: "no_go", ecarte_le: ilYa(4) }, // NO-GO dans la période
    { idweb: "cp-ec-2", motif: "no_go", ecarte_le: ilYa(60) }, // NO-GO hors période
    { idweb: "cp-ec-3", motif: "ia", ecarte_le: ilYa(1) }, // pas un NO-GO
    { idweb: "cp-ec-4", motif: "mots_cles", ecarte_le: ilYa(1) }, // pas un NO-GO
  ];
  expect((await s.from("offres_ecartees").insert(ecarts)).error).toBeNull();

  lecteur = await clientConnecte("lecteur");
});

afterAll(async () => {
  await clientService().rpc("vider_offres");
  await nettoyer();
});

describe("lireCompteurs", () => {
  it("compte les collectes, les écarts et les décisions de la période, et l'état actuel", async () => {
    const c = await lireCompteurs(lecteur, DEPUIS);
    expect(c).toEqual({
      collectes: 4, // 2 terminées, 1 échouée, 1 sur la borne ; l'en cours est exclue
      collectesEchouees: 1,
      collecteEnCours: true,
      avisNouveaux: 69, // nouveaux avis, pas avis reçus (71)
      ecartesMots: 51,
      ecartesIa: 9,
      aDecider: 2,
      enAttenteTri: 1,
      go: 1,
      noGo: 1,
      // Datée par son début, comme dans l'historique des collectes.
      derniereCollecte: { debut: ilYa(1, 1), statut: "terminee" },
    });
  });

  it("élargit la période : les éléments plus anciens entrent dans les comptes", async () => {
    const c = await lireCompteurs(lecteur, new Date(MAINTENANT - 90 * 86_400_000));
    expect([c.collectes, c.avisNouveaux, c.ecartesMots, c.ecartesIa, c.go, c.noGo]).toEqual([5, 169, 141, 14, 2, 2]);
  });

  it("exclut de la période une collecte lancée une milliseconde avant la borne", async () => {
    const c = await lireCompteurs(lecteur, new Date(DEPUIS.getTime() + 1));
    expect(c.collectes).toBe(3);
  });

  it("ne compte pas deux fois les avis relus par deux collectes qui se recouvrent", async () => {
    const avant = await lireCompteurs(lecteur, DEPUIS);
    const s = clientService();
    // Mêmes 300 avis reçus deux fois : la seconde collecte n'en trouve aucun de nouveau.
    const recouvrantes = [
      { declencheur: "auto", statut: "terminee", debut: ilYa(5, 1), fin: ilYa(5), nb_recus: 300, nb_nouveaux: 300, nb_ecartes_mots: 250, nb_ecartes_ia: 10 },
      { declencheur: "auto", statut: "terminee", debut: ilYa(4, 1), fin: ilYa(4), nb_recus: 300, nb_nouveaux: 0, nb_ecartes_mots: 0, nb_ecartes_ia: 0 },
    ];
    expect((await s.from("collectes").insert(recouvrantes)).error).toBeNull();
    const apres = await lireCompteurs(lecteur, DEPUIS);
    expect(apres.collectes - avant.collectes).toBe(2);
    expect(apres.avisNouveaux - avant.avisNouveaux).toBe(300);
    expect(apres.ecartesMots - avant.ecartesMots).toBe(250);
  });

  it("renvoie une dernière collecte nulle quand il n'y en a aucune", async () => {
    const s = clientService();
    await s.from("collectes").delete().gte("id", 0);
    const c = await lireCompteurs(lecteur, DEPUIS);
    expect([c.collectes, c.collectesEchouees, c.collecteEnCours, c.avisNouveaux, c.derniereCollecte]).toEqual([0, 0, false, 0, null]);
  });
});
