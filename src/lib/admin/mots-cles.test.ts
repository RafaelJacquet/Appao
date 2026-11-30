import { describe, expect, it } from "vitest";
import { analyserSaisie } from "./mots-cles";

describe("analyserSaisie", () => {
  it("sépare sur virgules, points-virgules et lignes, et nettoie les espaces", () => {
    expect(analyserSaisie("  handicap ,diversité;;\n  qualité   de vie \r\n\tinclusion\t, ,", [])).toEqual({
      aAjouter: ["handicap", "diversité", "qualité de vie", "inclusion"],
      doublons: [],
      invalides: [],
    });
    expect(analyserSaisie("   \n , ; ", [])).toEqual({ aAjouter: [], doublons: [], invalides: [] });
  });

  it("signale les doublons, accents et casse compris", () =>
    expect(analyserSaisie("Égalité, egalite ; RSE", ["rse"])).toEqual({ aAjouter: ["Égalité"], doublons: ["egalite", "RSE"], invalides: [] }));

  it("compare aux mots existants après normalisation (apostrophes, tirets, ligatures)", () => {
    expect(analyserSaisie("Maintien dans l'emploi, sœur, Bien-être", ["maintien dans l emploi", "soeur", "bien etre"])).toEqual({
      aAjouter: [],
      doublons: ["Maintien dans l'emploi", "sœur", "Bien-être"],
      invalides: [],
    });
  });

  it("rejette les mots de moins de 2 ou de plus de 60 caractères", () => {
    const soixante = "a".repeat(60);
    const soixanteEtUn = "b".repeat(61);
    expect(analyserSaisie(`x, QV, ${soixante}, ${soixanteEtUn}, --, é.`, [])).toEqual({
      aAjouter: ["QV", soixante],
      doublons: [],
      invalides: ["x", soixanteEtUn, "--", "é."],
    });
  });
});
