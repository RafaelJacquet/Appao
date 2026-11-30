import { describe, expect, it } from "vitest";
import { phraseComptes, phraseRecapitulatif, phraseSupprime } from "./phrases-vidage";

describe("phrases du vidage", () => {
  it("accorde chaque compte à son nombre", () => {
    expect(phraseComptes({ offres: 42, ecartees: 1318, regles: 9, collectes: 31 })).toBe(
      "42 offres, 1 318 offres écartées, 9 règles apprises, 31 collectes",
    );
    expect(phraseComptes({ offres: 0, ecartees: 1, regles: 1, collectes: 0 })).toBe("0 offre, 1 offre écartée, 1 règle apprise, 0 collecte");
  });

  it("accorde le récapitulatif au total", () => {
    expect(phraseRecapitulatif({ offres: 11, ecartees: 6, regles: 1, collectes: 0 })).toBe(
      "Seront supprimés : 11 offres, 6 offres écartées, 1 règle apprise, 0 collecte.",
    );
    expect(phraseRecapitulatif({ offres: 0, ecartees: 0, regles: 0, collectes: 1 })).toBe(
      "Sera supprimé : 0 offre, 0 offre écartée, 0 règle apprise, 1 collecte.",
    );
    expect(phraseRecapitulatif({ offres: 0, ecartees: 0, regles: 0, collectes: 0 })).toBe(
      "Rien à supprimer : 0 offre, 0 offre écartée, 0 règle apprise, 0 collecte.",
    );
    expect(phraseSupprime({ offres: 2, ecartees: 0, regles: 0, collectes: 0 })).toBe("Supprimés : 2 offres, 0 offre écartée, 0 règle apprise, 0 collecte.");
  });
});
