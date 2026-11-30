import { describe, expect, it } from "vitest";
import { coutUsd, TARIFS } from "./tarifs";

const MILLION = 1_000_000;
const rien = { jetonsEntree: 0, jetonsSortie: 0, jetonsCacheLus: 0, jetonsCacheEcrits: 0 };

describe("coutUsd", () => {
  it("applique les tarifs des trois modèles, en dollars par million de jetons", () => {
    expect(coutUsd("claude-opus-5-5", { ...rien, jetonsEntree: MILLION })).toBeCloseTo(4, 10);
    expect(coutUsd("claude-opus-5-5", { ...rien, jetonsSortie: MILLION })).toBeCloseTo(20, 10);
    expect(coutUsd("claude-sonnet-5-5", { ...rien, jetonsEntree: MILLION })).toBeCloseTo(2, 10);
    expect(coutUsd("claude-sonnet-5-5", { ...rien, jetonsSortie: MILLION })).toBeCloseTo(10, 10);
    expect(coutUsd("claude-haiku-5-5", { ...rien, jetonsEntree: MILLION })).toBeCloseTo(0.1, 10);
    expect(coutUsd("claude-haiku-5-5", { ...rien, jetonsSortie: MILLION })).toBeCloseTo(0.5, 10);
    expect(Object.keys(TARIFS).sort()).toEqual([
      "claude-haiku-5-5",
      "claude-opus-4-8",
      "claude-opus-5",
      "claude-opus-5-5",
      "claude-sonnet-5",
      "claude-sonnet-5-5",
    ]);
  });

  it("facture la lecture de cache à son tarif et l'écriture à 1,25 fois le tarif d'entrée", () => {
    expect(coutUsd("claude-opus-5-5", { ...rien, jetonsCacheLus: MILLION })).toBeCloseTo(0.2, 10);
    expect(coutUsd("claude-opus-5-5", { ...rien, jetonsCacheEcrits: MILLION })).toBeCloseTo(5, 10);
    expect(coutUsd("claude-sonnet-5-5", { ...rien, jetonsCacheLus: MILLION })).toBeCloseTo(0.1, 10);
    expect(coutUsd("claude-sonnet-5-5", { ...rien, jetonsCacheEcrits: MILLION })).toBeCloseTo(2.5, 10);
    expect(coutUsd("claude-haiku-5-5", { ...rien, jetonsCacheLus: MILLION })).toBeCloseTo(0.01, 10);
    expect(coutUsd("claude-haiku-5-5", { ...rien, jetonsCacheEcrits: MILLION })).toBeCloseTo(0.125, 10);
  });

  it("additionne les quatre sortes de jetons", () => {
    // 10 000 × 4 + 2 000 × 20 + 50 000 × 0,20 + 8 000 × 5, par million : 0,04 + 0,04 + 0,01 + 0,04.
    const c = { jetonsEntree: 10_000, jetonsSortie: 2_000, jetonsCacheLus: 50_000, jetonsCacheEcrits: 8_000 };
    expect(coutUsd("claude-opus-5-5", c)).toBeCloseTo(0.13, 10);
  });

  it("connaît les modèles de repli côté serveur (lecture de cache estimée à un dixième de l'entrée)", () => {
    for (const modele of ["claude-opus-5", "claude-opus-4-8"]) {
      expect(coutUsd(modele, { ...rien, jetonsEntree: MILLION })).toBeCloseTo(5, 10);
      expect(coutUsd(modele, { ...rien, jetonsSortie: MILLION })).toBeCloseTo(25, 10);
      expect(coutUsd(modele, { ...rien, jetonsCacheLus: MILLION })).toBeCloseTo(0.5, 10);
      expect(coutUsd(modele, { ...rien, jetonsCacheEcrits: MILLION })).toBeCloseTo(6.25, 10);
    }
    expect(coutUsd("claude-sonnet-5", { ...rien, jetonsEntree: MILLION, jetonsSortie: MILLION })).toBeCloseTo(12, 10);
    expect(coutUsd("claude-sonnet-5", { ...rien, jetonsCacheLus: MILLION })).toBeCloseTo(0.2, 10);
  });

  it("renvoie null pour un modèle absent de la table", () => {
    expect(coutUsd("claude-inconnu-9", { ...rien, jetonsEntree: 1000 })).toBeNull();
    expect(coutUsd("", rien)).toBeNull();
  });

  it("reconnaît un identifiant suivi d'une date de version", () => {
    expect(coutUsd("claude-sonnet-5-5-20261101", { ...rien, jetonsEntree: MILLION })).toBeCloseTo(2, 10);
  });

  it("vaut 0 pour une consommation nulle", () => {
    expect(coutUsd("claude-opus-5-5", rien)).toBe(0);
  });
});
