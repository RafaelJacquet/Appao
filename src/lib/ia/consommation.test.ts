import { describe, expect, it } from "vitest";
import { CONSOMMATION_NON_MESUREE, creerCompteurIa } from "./consommation";

const usage = (entree: number, sortie: number, lus = 0, ecrits = 0) => ({
  input_tokens: entree,
  output_tokens: sortie,
  cache_read_input_tokens: lus,
  cache_creation_input_tokens: ecrits,
});

describe("creerCompteurIa", () => {
  it("part de zéro appel, pour un coût de 0", () => {
    expect(creerCompteurIa().consommation()).toEqual({
      appels: 0,
      jetonsEntree: 0,
      jetonsSortie: 0,
      jetonsCacheLus: 0,
      jetonsCacheEcrits: 0,
      coutUsd: 0,
      coutPartiel: false,
    });
  });

  it("cumule les jetons et le coût de plusieurs appels", () => {
    const c = creerCompteurIa();
    c.surReponse({ modele: "claude-opus-5-5", usage: usage(10_000, 2_000, 0, 8_000) });
    c.surReponse({ modele: "claude-opus-5-5", usage: usage(1_000, 1_000, 50_000, 0) });
    const lu = c.consommation();
    expect(lu).toMatchObject({ appels: 2, jetonsEntree: 11_000, jetonsSortie: 3_000, jetonsCacheLus: 50_000, jetonsCacheEcrits: 8_000 });
    // (11 000 × 4 + 3 000 × 20 + 50 000 × 0,20 + 8 000 × 5) / 1 000 000
    expect(lu.coutUsd).toBeCloseTo(0.154, 10);
  });

  it("traite les compteurs de cache absents comme nuls", () => {
    const c = creerCompteurIa();
    c.surReponse({ modele: "claude-haiku-5-5", usage: { input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: null, cache_creation_input_tokens: null } });
    expect(c.consommation()).toMatchObject({ appels: 1, jetonsCacheLus: 0, jetonsCacheEcrits: 0 });
    expect(c.consommation().coutUsd).toBeCloseTo(0.1, 10);
  });

  it("compte un appel servi par un autre modèle connu (sans itérations) au tarif de ce modèle", () => {
    const c = creerCompteurIa();
    c.surReponse({ modele: "claude-opus-5-5", usage: usage(1_000_000, 0) }); // 4 $
    c.surReponse({ modele: "claude-sonnet-5-5", usage: usage(1_000_000, 0) }); // repli : 2 $
    expect(c.consommation().coutUsd).toBeCloseTo(6, 10);
    expect(c.consommation().appels).toBe(2);
  });

  it("un modèle absent de la table rend le coût partiel : il reste connu, comme un minimum", () => {
    const c = creerCompteurIa();
    c.surReponse({ modele: "claude-opus-5-5", usage: usage(1_000_000, 0) }); // 4 $
    c.surReponse({ modele: "claude-mystere-1", usage: usage(2_000, 200) });
    expect(c.consommation()).toEqual({
      appels: 2,
      jetonsEntree: 1_002_000,
      jetonsSortie: 200,
      jetonsCacheLus: 0,
      jetonsCacheEcrits: 0,
      coutUsd: 4,
      coutPartiel: true,
    });
  });

  it("repli côté serveur vers un modèle connu : chaque itération au tarif de son propre modèle", () => {
    const c = creerCompteurIa();
    // Tentative refusée par Opus 5.5 (entrée facturée), puis réponse servie par Opus 4.8.
    c.surReponse({
      modele: "claude-opus-4-8",
      usage: {
        ...usage(500, 20), // premier niveau : la seule tentative finale, à ne pas compter deux fois
        iterations: [
          { type: "message", model: "claude-opus-5-5", ...usage(1_000_000, 0) }, // 4 $
          { type: "fallback_message", model: "claude-opus-4-8", ...usage(500, 20, 1_000_000) }, // 0,0025 + 0,0005 + 0,5 $
        ],
      },
    });
    const lu = c.consommation();
    expect(lu).toMatchObject({ appels: 1, jetonsEntree: 1_000_500, jetonsSortie: 20, jetonsCacheLus: 1_000_000, coutPartiel: false });
    expect(lu.coutUsd).toBeCloseTo(4 + 0.0025 + 0.0005 + 0.5, 10);
  });

  it("repli vers un modèle inconnu : coût partiel, les itérations connues comptées", () => {
    const c = creerCompteurIa();
    c.surReponse({
      modele: "claude-futur-9",
      usage: {
        ...usage(10, 10),
        iterations: [
          { type: "message", model: "claude-opus-5-5", ...usage(1_000_000, 0) },
          { type: "fallback_message", model: "claude-futur-9", ...usage(3_000, 300) },
        ],
      },
    });
    expect(c.consommation()).toMatchObject({ appels: 1, jetonsEntree: 1_003_000, jetonsSortie: 300, coutUsd: 4, coutPartiel: true });
  });

  it("une itération sans modèle ou sans consommation lisible rend le coût partiel", () => {
    const sansModele = creerCompteurIa();
    sansModele.surReponse({ modele: "claude-opus-5-5", usage: { ...usage(1, 1), iterations: [{ type: "message", model: null, ...usage(1_000_000, 0) }] } });
    expect(sansModele.consommation()).toMatchObject({ coutUsd: 0, coutPartiel: true, jetonsEntree: 1_000_000 });
    const illisible = creerCompteurIa();
    illisible.surReponse({ modele: "claude-opus-5-5", usage: { ...usage(1, 1), iterations: [{ type: "message", model: "claude-opus-5-5" }] } });
    expect(illisible.consommation()).toMatchObject({ appels: 1, coutUsd: 0, coutPartiel: true, jetonsEntree: 0 });
  });

  it("réponse sans itérations (absentes, nulles ou vides) : la consommation de premier niveau, au modèle de la réponse", () => {
    for (const iterations of [undefined, null, []]) {
      const c = creerCompteurIa();
      c.surReponse({ modele: "claude-sonnet-5-5", usage: { ...usage(1_000_000, 0), iterations } });
      expect(c.consommation()).toMatchObject({ appels: 1, jetonsEntree: 1_000_000, coutPartiel: false });
      expect(c.consommation().coutUsd).toBeCloseTo(2, 10);
    }
  });

  it("renvoie une copie : la lecture ne bouge plus quand le cumul avance", () => {
    const c = creerCompteurIa();
    const avant = c.consommation();
    c.surReponse({ modele: "claude-opus-5-5", usage: usage(10, 10) });
    expect(avant.appels).toBe(0);
  });

  it("sans mesure : zéro appel et coût inconnu", () => {
    expect(CONSOMMATION_NON_MESUREE).toEqual({
      appels: 0,
      jetonsEntree: 0,
      jetonsSortie: 0,
      jetonsCacheLus: 0,
      jetonsCacheEcrits: 0,
      coutUsd: null,
      coutPartiel: false,
    });
  });
});
