import { describe, expect, it } from "vitest";
import { normaliser, trouverMots } from "./mots-cles";

describe("normaliser", () => {
  it("applique la règle de la colonne mot_normalise", () => {
    expect(normaliser("burn-out")).toBe("burn out");
    expect(normaliser("l'emploi")).toBe("l emploi");
    expect(normaliser("Égalité professionnelle")).toBe("egalite professionnelle");
  });
  it("gère apostrophes typographiques, ligatures et espaces", () => {
    expect(normaliser("l’emploi")).toBe("l emploi");
    expect(normaliser("  CŒUR   d'Æther,  ")).toBe("coeur d aether");
    expect(normaliser("QVCT/RPS")).toBe("qvct rps");
    expect(normaliser("")).toBe("");
  });
});

describe("trouverMots", () => {
  it("ignore casse et accents", () =>
    expect(trouverMots("ÉGALITÉ Professionnelle", ["égalité professionnelle"])).toEqual(["égalité professionnelle"]));
  it("accepte les pluriels", () =>
    expect(trouverMots("des formations aux handicaps", ["formation", "handicap"])).toEqual(["formation", "handicap"]));
  it("accepte les formes en x, e et es", () => {
    expect(trouverMots("des travaux", ["travau"])).toEqual(["travau"]);
    expect(trouverMots("une salariée, des salariées", ["salarié"])).toEqual(["salarié"]);
  });
  it("ne trouve pas un mot contenu dans un autre", () =>
    expect(trouverMots("en conclusion du marché", ["inclusion"])).toEqual([]));
  it("ne confond pas handicap et handicapant", () =>
    expect(trouverMots("un trajet handicapant", ["handicap"])).toEqual([]));
  it("trouve une expression malgré apostrophes et tirets", () =>
    expect(trouverMots("la qualité-de-vie au travail", ["qualité de vie au travail"])).toHaveLength(1));
  it("exige les mots d'une expression à la suite", () =>
    expect(trouverMots("qualité des repas et vie au travail", ["qualité de vie au travail"])).toEqual([]));
  it("gère les sigles", () =>
    expect(trouverMots("démarche QVCT/RPS", ["qvct", "rps"])).toEqual(["qvct", "rps"]));
  it("renvoie [] pour un texte ou une banque vide", () => {
    expect(trouverMots("", ["handicap"])).toEqual([]);
    expect(trouverMots("   ", ["handicap"])).toEqual([]);
    expect(trouverMots("handicap", [])).toEqual([]);
  });
  it("dédoublonne", () =>
    expect(trouverMots("handicap, handicap", ["handicap", "Handicap"])).toHaveLength(1));
  it("un mot-clé vide ou fait d'espaces ne correspond jamais", () => {
    expect(trouverMots("du texte quelconque", ["", "   ", "-", "'"])).toEqual([]);
  });
  it("échappe les caractères spéciaux d'un mot-clé", () => {
    expect(trouverMots("un texte", [".*", "(a|b", "[x]"])).toEqual([]);
  });
  it("garde la graphie d'origine et l'ordre de la banque", () =>
    expect(trouverMots("RPS et Handicap", ["Handicap", "RPS"])).toEqual(["Handicap", "RPS"]));
});
