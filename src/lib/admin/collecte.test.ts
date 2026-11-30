import { describe, expect, it } from "vitest";
import type { Utilisateur } from "@/lib/auth/droits";
import { creerDepotMemoire, type CollecteMemoire } from "@/lib/circuit/depot-memoire";
import { preparerCollecteManuelle } from "./collecte";
import { coutLisible, detailCout, dureeLisible, phraseBilan, phraseCout, phraseProgression, type EtatCollecte } from "./phrases-collecte";

const MAINTENANT = new Date("2026-11-27T08:00:00Z");
const ADMIN: Utilisateur = { id: "u-admin", email: "a@appao.test", nom: "Admin", role: "administrateur" };
const VALIDATEUR: Utilisateur = { id: "u-val", email: "v@appao.test", nom: "Val", role: "validateur" };
const BILAN_VIDE = {
  nbRecus: 0,
  nbNouveaux: 0,
  nbEcartesMots: 0,
  nbEcartesIa: 0,
  nbRetenus: 0,
  nbEnAttente: 0,
  nbRectificatifs: 0,
  iaAppels: 0,
  iaJetonsEntree: 0,
  iaJetonsSortie: 0,
  iaJetonsCacheLus: 0,
  iaJetonsCacheEcrits: 0,
  coutUsd: null,
  coutPartiel: false,
};

function collecteEnCours(o: Partial<CollecteMemoire> = {}): CollecteMemoire {
  return {
    id: 4,
    declencheur: "auto",
    lancePar: null,
    debut: MAINTENANT.toISOString(),
    fin: null,
    derniereActivite: MAINTENANT.toISOString(),
    statut: "en_cours",
    bilan: { ...BILAN_VIDE },
    erreur: null,
    ...o,
  };
}

const sansAvis = {
  recupererDerniersAvis: async () => [],
  recupererAvisDepuis: async () => {
    throw new Error("mode inattendu");
  },
};

describe("preparerCollecteManuelle", () => {
  it("refuse un compte qui n'est pas administrateur, sans ouvrir de collecte", async () => {
    const depot = creerDepotMemoire({ motsCles: [{ mot: "handicap", actif: true }] }, () => MAINTENANT);
    expect(await preparerCollecteManuelle(depot, VALIDATEUR, MAINTENANT)).toEqual({
      ok: false,
      message: "Action réservée à l'administrateur.",
    });
    expect(depot.etat.collectes).toEqual([]);
  });

  it("refuse sans mot-clé actif, sans ouvrir de collecte", async () => {
    const depot = creerDepotMemoire({ motsCles: [{ mot: "handicap", actif: false }] }, () => MAINTENANT);
    expect(await preparerCollecteManuelle(depot, ADMIN, MAINTENANT)).toEqual({
      ok: false,
      message: "Aucun mot-clé actif : ajoutez des mots-clés avant de lancer une collecte.",
    });
    expect(depot.etat.collectes).toEqual([]);
  });

  it("refuse pendant une autre collecte", async () => {
    const depot = creerDepotMemoire(
      { motsCles: [{ mot: "handicap", actif: true }], collectes: [collecteEnCours()] },
      () => MAINTENANT,
    );
    expect(await preparerCollecteManuelle(depot, ADMIN, MAINTENANT)).toEqual({
      ok: false,
      message: "Une collecte est déjà en cours. Attendez sa fin pour en lancer une autre.",
    });
    expect(depot.etat.collectes).toHaveLength(1);
  });

  it("libère d'abord un verrou périmé de plus de 30 minutes", async () => {
    const vieux = new Date(MAINTENANT.getTime() - 31 * 60_000).toISOString();
    const depot = creerDepotMemoire(
      { motsCles: [{ mot: "handicap", actif: true }], collectes: [collecteEnCours({ debut: vieux, derniereActivite: vieux })] },
      () => MAINTENANT,
    );
    const r = await preparerCollecteManuelle(depot, ADMIN, MAINTENANT);
    expect(r.ok).toBe(true);
    expect(depot.etat.collectes[0].statut).toBe("echouee");
  });

  it("ouvre la collecte tout de suite, puis la déroule et la ferme sous le même numéro", async () => {
    const depot = creerDepotMemoire({ motsCles: [{ mot: "handicap", actif: true }] }, () => MAINTENANT);
    const r = await preparerCollecteManuelle(depot, ADMIN, MAINTENANT);
    if (!r.ok) throw new Error(r.message);
    expect(depot.etat.collectes).toHaveLength(1);
    expect(depot.etat.collectes[0]).toMatchObject({ id: r.idCollecte, statut: "en_cours", declencheur: "manuel", lancePar: "u-admin" });

    const resultat = await r.executer({ boamp: sansAvis, appelIa: null, maintenant: () => MAINTENANT });
    expect(resultat).toMatchObject({ ok: true, idCollecte: r.idCollecte });
    expect(depot.etat.collectes).toHaveLength(1);
    expect(depot.etat.collectes[0].statut).toBe("terminee");
  });
});

function etat(o: Partial<EtatCollecte> = {}): EtatCollecte {
  return {
    id: 1,
    statut: "en_cours",
    declencheur: "manuel",
    debut: "2026-11-27T08:00:00Z",
    fin: null,
    ...BILAN_VIDE,
    erreur: null,
    avertissement: null,
    ...o,
  };
}

describe("phrases de la collecte", () => {
  it("la collecte réelle n° 266 : l'arrivée s'additionne, puis le tri", () => {
    const reelle = etat({ statut: "terminee", nbRecus: 300, nbNouveaux: 300, nbEcartesMots: 227, nbRectificatifs: 46, nbEcartesIa: 27, nbRetenus: 0 });
    expect(phraseBilan(reelle)).toBe(
      "300 avis reçus, dont 300 nouveaux : 227 écartés par mots-clés, 46 rectificatifs, 27 gardés pour le tri par l'IA. Tri par l'IA : 0 retenue, 27 écartées.",
    );
  });

  it("dit quand le tri porte aussi sur des offres en attente des collectes précédentes", () => {
    // 5 nouveaux = 3 écartés + 0 rectificatif + 2 gardés ; 13 en attente, dont 11 anciennes.
    const e = etat({ statut: "terminee", nbRecus: 300, nbNouveaux: 5, nbEcartesMots: 3, nbRectificatifs: 0, nbEnAttente: 13 });
    expect(phraseBilan(e)).toBe(
      "300 avis reçus, dont 5 nouveaux : 3 écartés par mots-clés, 0 rectificatif, 2 gardés pour le tri par l'IA. " +
        "Tri par l'IA, offres en attente des collectes précédentes comprises : 0 retenue, 0 écartée. 13 en attente.",
    );
  });

  it("aucun nouvel avis : une seule phrase", () => {
    expect(phraseBilan(etat({ statut: "terminee", nbRecus: 300 }))).toBe("300 avis reçus, aucun nouveau.");
    // Rien de nouveau, mais d'anciennes offres triées cette fois : le tri le dit.
    expect(phraseBilan(etat({ statut: "terminee", nbRecus: 300, nbRetenus: 1 }))).toBe(
      "300 avis reçus, aucun nouveau. Tri par l'IA, offres en attente des collectes précédentes comprises : 1 retenue, 0 écartée.",
    );
  });

  it("accorde au singulier", () => {
    expect(phraseBilan(etat({ statut: "terminee", nbRecus: 1, nbNouveaux: 1, nbEnAttente: 1 }))).toBe(
      "1 avis reçu, dont 1 nouveau : 0 écarté par mots-clés, 0 rectificatif, 1 gardé pour le tri par l'IA. Tri par l'IA : 0 retenue, 0 écartée. 1 en attente.",
    );
    expect(phraseBilan(etat({ statut: "terminee", nbRecus: 3, nbNouveaux: 3, nbEcartesMots: 1, nbRectificatifs: 1, nbEcartesIa: 1 }))).toBe(
      "3 avis reçus, dont 3 nouveaux : 1 écarté par mots-clés, 1 rectificatif, 1 gardé pour le tri par l'IA. Tri par l'IA : 0 retenue, 1 écartée.",
    );
    // Tout écarté par mots-clés : pas de phrase de tri.
    expect(phraseBilan(etat({ statut: "terminee", nbRecus: 2, nbNouveaux: 2, nbEcartesMots: 2 }))).toBe(
      "2 avis reçus, dont 2 nouveaux : 2 écartés par mots-clés, 0 rectificatif, 0 gardé pour le tri par l'IA.",
    );
  });

  it("pendant la collecte : début, puis progression partielle", () => {
    expect(phraseProgression(etat())).toBe("Lecture des avis du BOAMP et tri par mots-clés…");
    expect(
      phraseProgression(etat({ nbRecus: 200, nbNouveaux: 180, nbEcartesMots: 150, nbRectificatifs: 18, nbRetenus: 5, nbEcartesIa: 2, nbEnAttente: 5 })),
    ).toBe(
      "200 avis reçus, dont 180 nouveaux : 150 écartés par mots-clés, 18 rectificatifs, 12 gardés pour le tri par l'IA. Tri par l'IA : 5 retenues, 2 écartées. 5 en attente…",
    );
  });

  it("donne une durée lisible", () => {
    expect(dureeLisible("2026-11-27T08:00:00Z", "2026-11-27T08:00:45Z")).toBe("45 s");
    expect(dureeLisible("2026-11-27T08:00:00Z", "2026-11-27T08:02:14Z")).toBe("2 min 14 s");
    expect(dureeLisible("2026-11-27T08:00:00Z", "2026-11-27T09:03:30Z")).toBe("1 h 3 min");
    expect(dureeLisible("2026-11-27T08:00:00Z", null)).toBeNull();
  });
});

describe("coût de la collecte", () => {
  // Espaces du format français : insécable avant « $ », fine insécable entre les milliers.
  const $ = "\u00a0$";
  const mille = (n: string) => n.replace(" ", "\u202f");
  const mesuree = (coutUsd: number | null, o: Partial<EtatCollecte> = {}) =>
    etat({ statut: "terminee", iaAppels: 28, nbRetenus: 5, nbEcartesIa: 23, coutUsd, ...o });

  it("affiche 0 $ pour une collecte mesurée sans aucun appel à l'IA", () => {
    expect(coutLisible(etat({ statut: "terminee", nbRecus: 300, coutUsd: 0 }))).toBe(`0${$}`);
  });

  it("affiche « moins de 0,01 $ » pour un coût nul ou inférieur à un centime dès qu'il y a eu un appel", () => {
    expect(coutLisible(mesuree(0.0042, { iaAppels: 1 }))).toBe(`moins de 0,01${$}`);
    expect(coutLisible(mesuree(0.0099))).toBe(`moins de 0,01${$}`);
    expect(coutLisible(mesuree(0, { iaAppels: 1 }))).toBe(`moins de 0,01${$}`);
  });

  it("affiche le montant en dollars, deux décimales, au format français", () => {
    expect(coutLisible(mesuree(0.43))).toBe(`0,43${$}`);
    expect(coutLisible(mesuree(0.4321))).toBe(`0,43${$}`);
    expect(coutLisible(mesuree(0.01))).toBe(`0,01${$}`);
    expect(coutLisible(mesuree(12.5))).toBe(`12,50${$}`);
    expect(coutLisible(mesuree(1234.5))).toBe(`${mille("1 234,50")}${$}`);
  });

  it("affiche un coût partiel comme un minimum", () => {
    expect(coutLisible(mesuree(0.43, { coutPartiel: true }))).toBe(`au moins 0,43${$}`);
    expect(coutLisible(mesuree(0.002, { coutPartiel: true }))).toBe(`moins de 0,01${$} connu`);
  });

  it("affiche toujours « Non mesuré » pour un coût nul (null), sans regarder les offres triées", () => {
    expect(coutLisible(mesuree(null))).toBe("Non mesuré");
    expect(coutLisible(etat({ statut: "terminee", nbEcartesIa: 28, coutUsd: null }))).toBe("Non mesuré");
    expect(coutLisible(etat({ statut: "echouee", coutUsd: null }))).toBe("Non mesuré");
  });

  it("détaille appels et jetons pour le survol, cache compris", () => {
    const base = { iaJetonsEntree: 16_800, iaJetonsCacheLus: 84_000, iaJetonsSortie: 11_200 };
    expect(detailCout(mesuree(0.43, base))).toBe(
      `28 appels, ${mille("100 800")} jetons en entrée, dont ${mille("84 000")} lus en cache, ${mille("11 200")} en sortie`,
    );
    expect(detailCout(mesuree(0.43, { ...base, iaJetonsEntree: 14_800, iaJetonsCacheEcrits: 2_000 }))).toBe(
      `28 appels, ${mille("100 800")} jetons en entrée, dont ${mille("84 000")} lus et ${mille("2 000")} écrits en cache, ${mille("11 200")} en sortie`,
    );
    expect(detailCout(mesuree(0.01, { iaAppels: 1, iaJetonsEntree: 900, iaJetonsCacheEcrits: 100, iaJetonsSortie: 1 }))).toBe(
      `1 appel, ${mille("1 000")} jetons en entrée, dont 100 écrits en cache, 1 en sortie`,
    );
    expect(detailCout(mesuree(0.01, { iaAppels: 1, iaJetonsEntree: 900, iaJetonsSortie: 1 }))).toBe("1 appel, 900 jetons en entrée, 1 en sortie");
    expect(detailCout(etat({ statut: "terminee", coutUsd: 0 }))).toBe("Aucun appel à l'IA");
    expect(detailCout(etat({ statut: "terminee", nbEcartesIa: 28, coutUsd: null }))).toBe("Collecte antérieure à la mesure du coût");
    expect(detailCout(mesuree(0.43, { coutPartiel: true, iaAppels: 2, iaJetonsEntree: 10, iaJetonsSortie: 5 }))).toBe(
      "Coût partiel : une partie de la consommation n'a pas pu être chiffrée (modèle absent de la table des tarifs). 2 appels, 10 jetons en entrée, 5 en sortie",
    );
  });

  it("donne la phrase du bilan et de la progression", () => {
    expect(phraseCout(mesuree(0.43))).toBe(`Coût du tri par l'IA : 0,43${$}`);
    expect(phraseCout(mesuree(0.43, { coutPartiel: true }))).toBe(`Coût du tri par l'IA : au moins 0,43${$}`);
    expect(phraseCout(mesuree(null))).toBe("Coût du tri par l'IA : non mesuré");
    expect(phraseCout(etat({ coutUsd: 0 }))).toBe(`Coût du tri par l'IA : 0${$}`);
  });
});
