import { describe, expect, it } from "vitest";
import { quandCollecte } from "@/lib/format";
import { phraseEtat, phraseProchaineCollecte, pluriel, texteADeciderVide } from "./phrase-etat";

// Hiver : Paris = UTC + 1. Midi à Paris le 27 novembre 2026 = 11h00 UTC.
const MAINTENANT = new Date("2026-11-27T11:00:00Z");

describe("quandCollecte", () => {
  it("dit ce matin, cet après-midi, ce soir selon l'heure de Paris", () => {
    expect(quandCollecte("2026-11-27T06:00:00Z", MAINTENANT)).toBe("ce matin à 7h00");
    expect(quandCollecte("2026-11-27T10:59:00Z", MAINTENANT)).toBe("ce matin à 11h59");
    expect(quandCollecte("2026-11-27T11:00:00Z", MAINTENANT)).toBe("cet après-midi à 12h00");
    expect(quandCollecte("2026-11-27T16:59:00Z", MAINTENANT)).toBe("cet après-midi à 17h59");
    expect(quandCollecte("2026-11-27T17:00:00Z", new Date("2026-11-27T20:00:00Z"))).toBe("ce soir à 18h00");
  });

  it("change de jour à minuit heure de Paris, pas à minuit UTC", () => {
    const apresMinuit = new Date("2026-11-27T23:30:00Z"); // 00h30 le 28 à Paris
    expect(quandCollecte("2026-11-27T22:30:00Z", apresMinuit)).toBe("hier à 23h30"); // 23h30 le 27 à Paris
    expect(quandCollecte("2026-11-27T23:10:00Z", apresMinuit)).toBe("ce matin à 0h10");
    expect(quandCollecte("2026-11-27T22:59:00Z", new Date("2026-11-27T22:59:30Z"))).toBe("ce soir à 23h59");
  });

  it("dit hier, puis la date courte au-delà", () => {
    expect(quandCollecte("2026-11-26T06:00:00Z", MAINTENANT)).toBe("hier à 7h00");
    expect(quandCollecte("2026-11-24T06:00:00Z", MAINTENANT)).toBe("le 24 nov. à 7h00");
  });
});

describe("pluriel", () => {
  it("met le singulier à 0 et 1, le pluriel au-delà", () => {
    expect([pluriel(0, "collecte", "collectes"), pluriel(1, "collecte", "collectes"), pluriel(2, "collecte", "collectes")]).toEqual([
      "0 collecte",
      "1 collecte",
      "2 collectes",
    ]);
  });
});

describe("phraseEtat", () => {
  const debut = "2026-11-27T06:00:00Z";
  it("annonce la dernière collecte et les offres à décider", () => {
    expect(phraseEtat({ aDecider: 3, derniereCollecte: { debut, statut: "terminee" } }, MAINTENANT)).toBe(
      "Dernière collecte ce matin à 7h00, 3 offres à décider.",
    );
  });
  it("accorde une offre unique et aucune offre", () => {
    expect(phraseEtat({ aDecider: 1, derniereCollecte: { debut, statut: "terminee" } }, MAINTENANT)).toBe(
      "Dernière collecte ce matin à 7h00, 1 offre à décider.",
    );
    expect(phraseEtat({ aDecider: 0, derniereCollecte: { debut, statut: "terminee" } }, MAINTENANT)).toBe(
      "Dernière collecte ce matin à 7h00, aucune offre à décider.",
    );
  });
  it("dit qu'une collecte a échoué", () => {
    expect(phraseEtat({ aDecider: 2, derniereCollecte: { debut, statut: "echouee" } }, MAINTENANT)).toBe(
      "La dernière collecte a échoué ce matin à 7h00, 2 offres à décider.",
    );
  });
  it("dit qu'aucune collecte n'est terminée", () => {
    expect(phraseEtat({ aDecider: 1, derniereCollecte: null }, MAINTENANT)).toBe(
      "Aucune collecte terminée pour le moment, 1 offre à décider.",
    );
  });
});

describe("page « À décider » vide", () => {
  it("annonce la prochaine collecte quand le planificateur est actif", () => {
    expect(phraseProchaineCollecte(true, MAINTENANT)).toBe("La prochaine collecte a lieu à 19h.");
    expect(phraseProchaineCollecte(true, new Date("2026-11-27T20:00:00Z"))).toBe("La prochaine collecte a lieu demain à 7h.");
  });
  it("dit que la collecte automatique est désactivée sinon", () => {
    expect(phraseProchaineCollecte(false, MAINTENANT)).toBe("La collecte automatique est désactivée.");
  });
  it("dit combien d'offres attendent le tri par l'IA", () => {
    expect(texteADeciderVide(0, true, MAINTENANT)).toBe("La prochaine collecte a lieu à 19h.");
    expect(texteADeciderVide(1, true, MAINTENANT)).toBe("1 offre attend le tri par l'IA. La prochaine collecte a lieu à 19h.");
    expect(texteADeciderVide(12, false, MAINTENANT)).toBe(
      "12 offres attendent le tri par l'IA. La collecte automatique est désactivée.",
    );
  });
});
