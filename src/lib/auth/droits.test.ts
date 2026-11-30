import { describe, expect, it } from "vitest";
import { entreesDeNavigation, peutAdministrer, peutDecider } from "./droits";

describe("peutDecider", () => {
  it("refuse la décision au lecteur", () => {
    expect(peutDecider("lecteur")).toBe(false);
  });

  it("accorde la décision au validateur et à l'administrateur", () => {
    expect(peutDecider("validateur")).toBe(true);
    expect(peutDecider("administrateur")).toBe(true);
  });
});

describe("peutAdministrer", () => {
  it("réserve l'administration à l'administrateur", () => {
    expect(peutAdministrer("validateur")).toBe(false);
    expect(peutAdministrer("lecteur")).toBe(false);
    expect(peutAdministrer("administrateur")).toBe(true);
  });
});

describe("entreesDeNavigation", () => {
  it("donne au lecteur les quatre pages de consultation, sans Administration", () => {
    expect(entreesDeNavigation("lecteur")).toEqual([
      { href: "/a-decider", libelle: "À décider" },
      { href: "/retenues", libelle: "Retenues" },
      { href: "/ecartees", libelle: "Écartées" },
      { href: "/tableau-de-bord", libelle: "Tableau de bord" },
    ]);
  });

  it("ne donne pas Administration au validateur", () => {
    const libelles = entreesDeNavigation("validateur").map((entree) => entree.libelle);
    expect(libelles).not.toContain("Administration");
  });

  it("ajoute Administration en dernier pour l'administrateur", () => {
    const entrees = entreesDeNavigation("administrateur");
    expect(entrees).toHaveLength(5);
    expect(entrees.at(-1)).toEqual({ href: "/admin/collecte", libelle: "Administration" });
  });
});
