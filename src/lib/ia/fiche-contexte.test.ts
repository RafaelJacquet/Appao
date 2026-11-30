import { describe, expect, it } from "vitest";
import { assemblerFiche, type FicheContexte } from "./fiche-contexte";

const fiche: FicheContexte = {
  socle: "FrenchFlair fait du conseil et de la formation en diversité et inclusion.",
  regles: [
    { id: 12, texte: "Écarter si le marché porte sur des travaux." },
    { id: 3, texte: "Écarter si le délai de réponse est inférieur à 10 jours." },
  ],
  decisions: [
    { sens: "go", objet: "Formation au handicap", client: "Ville de Lyon", classement: "peut_faire" },
    { sens: "no_go", client: null, raison: "Marché réservé aux entreprises adaptées." },
  ],
};

describe("assemblerFiche", () => {
  it("place le socle, puis les règles numérotées par id, puis les décisions", () => {
    const texte = assemblerFiche(fiche);
    const socle = texte.indexOf(fiche.socle);
    const regle3 = texte.indexOf("[règle 3] Écarter si le délai de réponse est inférieur à 10 jours.");
    const regle12 = texte.indexOf("[règle 12] Écarter si le marché porte sur des travaux.");
    const go = texte.indexOf("GO (peut faire) : Formation au handicap (Ville de Lyon)");
    const noGo = texte.indexOf("NO-GO : Marché réservé aux entreprises adaptées. (acheteur non précisé)");
    expect(socle).toBeGreaterThanOrEqual(0);
    expect(regle3).toBeGreaterThan(socle);
    expect(regle12).toBeGreaterThan(regle3);
    expect(go).toBeGreaterThan(regle12);
    expect(noGo).toBeGreaterThan(go);
  });

  it("produit exactement le même texte pour la même fiche (cache)", () => {
    const copie: FicheContexte = structuredClone(fiche);
    const melangee: FicheContexte = { ...copie, regles: [...copie.regles].reverse() };
    expect(assemblerFiche(fiche)).toBe(assemblerFiche(fiche));
    expect(assemblerFiche(copie)).toBe(assemblerFiche(fiche));
    expect(assemblerFiche(melangee)).toBe(assemblerFiche(fiche));
  });

  it("indique « Aucune règle apprise pour l'instant. » quand il n'y en a pas", () => {
    const texte = assemblerFiche({ ...fiche, regles: [] });
    expect(texte).toContain("Aucune règle apprise pour l'instant.");
    expect(texte).not.toContain("[règle");
  });
});
