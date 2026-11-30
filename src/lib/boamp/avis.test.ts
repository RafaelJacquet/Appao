import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  aplatirDonnees,
  estAvisATraiter,
  estRectificatif,
  normaliserAvis,
} from "./avis";

function fixture(nom: string): Record<string, unknown> {
  const chemin = join(process.cwd(), "tests", "fixtures", "boamp", `${nom}.json`);
  return JSON.parse(readFileSync(chemin, "utf8"));
}

describe("normaliserAvis", () => {
  it("normalise un avis de marché", () => {
    const a = normaliserAvis(fixture("appel-offre"))!;
    expect(a.idweb).toMatch(/^\d{2}-\d+$/);
    expect(a.urlAvis).toContain(a.idweb);
    expect(a.texte).toContain(a.objet);
    expect(a.texte).not.toContain('{"'); // le JSON est aplati en texte
    expect(estAvisATraiter(a)).toBe(true);
    expect(a.dateParution).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(a.dateLimite).toContain("2026-12-23");
    expect(a.client).toBe("Commune de Vieux-habitants");
    expect(a.descripteurs).toContain("Bâtiment");
    expect(a.idwebOrigine).toBeNull();
    expect(a.texte).toContain("DEMOLITION/GROS OEUVRE");
    expect(a.brut.idweb).toBe(a.idweb);
  });

  it("reconnaît un rectificatif et son avis d'origine", () => {
    const a = normaliserAvis(fixture("rectificatif"))!;
    expect(estRectificatif(a)).toBe(true);
    expect(estAvisATraiter(a)).toBe(true);
    expect(a.idwebOrigine).not.toBeNull();
    expect(a.idwebOrigine).toMatch(/^\d{2}-\d+$/);
    expect(a.idwebLies).toEqual(["26-109370"]);
  });

  it("garde tous les numéros de annonce_lie, le premier restant l'origine", () => {
    const base = fixture("rectificatif");
    const a = normaliserAvis({ ...base, annonce_lie: ["26-115301", "26-109370"] })!;
    expect(a.idwebOrigine).toBe("26-115301");
    expect(a.idwebLies).toEqual(["26-115301", "26-109370"]);
    expect(normaliserAvis({ ...base, annonce_lie: null })!.idwebLies).toEqual([]);
  });

  it("reconnaît un rectificatif par son état quand l'avis d'origine est connu", () => {
    const base = fixture("appel-offre");
    const avecOrigine = normaliserAvis({ ...base, etat: "RECTIFICATIF", annonce_lie: ["25-1"] })!;
    const sansOrigine = normaliserAvis({ ...base, etat: "RECTIFICATIF", annonce_lie: null })!;
    expect(estRectificatif(avecOrigine)).toBe(true);
    expect(estRectificatif(sansOrigine)).toBe(false);
  });

  it("écarte un avis d'attribution", () => {
    const a = normaliserAvis(fixture("attribution"))!;
    expect(estAvisATraiter(a)).toBe(false);
    expect(estRectificatif(a)).toBe(false);
  });

  it("survit à des donnees illisibles en gardant l'objet", () => {
    const a = normaliserAvis(fixture("donnees-illisibles"))!;
    expect(a.texte).toContain(a.objet);
    expect(a.texte).not.toContain("pas du json");
  });

  it("renvoie null sans idweb", () => {
    expect(normaliserAvis({ objet: "x" })).toBeNull();
    expect(normaliserAvis({ idweb: "", objet: "x" })).toBeNull();
    expect(normaliserAvis(null)).toBeNull();
    expect(normaliserAvis("texte")).toBeNull();
  });
});

describe("avis eForms réel (JOUE)", () => {
  const a = normaliserAvis(fixture("appel-offre-eforms"))!;
  const donnees = JSON.parse(String(fixture("appel-offre-eforms").donnees));

  it("la fixture exerce une vraie structure eForms", () => {
    const brut = String(fixture("appel-offre-eforms").donnees);
    expect(brut.length).toBeGreaterThan(15_000);
    expect(brut.length).toBeLessThan(40_000);
    expect(Object.keys(donnees)).toEqual(["EFORMS"]);
    expect(brut).toContain('"#text"');
    expect(brut).toContain('"@listName"');
    expect(brut).toContain("ORG-0001");
    expect(brut).toContain("LOT-0001");
    expect(brut).toContain("LOT-0002");
  });

  it("garde la description du marché dans le texte", () => {
    expect(a.texte).toContain(a.objet);
    expect(a.texte).toContain("CAP Territoires a fait le choix de mobiliser");
    expect(a.texte).toContain("ORG-0001");
  });

  it("n'y met aucune valeur d'attribut @…", () => {
    for (const v of ["buyer-legal-type", "notice-subtype", "selection-criteria-source", "award-criterion-type", "eu-funded"]) {
      expect(a.texte).not.toContain(v);
    }
    // Aucune valeur d'attribut du JSON, quelle qu'elle soit, ne doit être une ligne du texte
    // (sauf si la même valeur existe aussi comme texte de contenu).
    const lignes = new Set(a.texte.split("\n"));
    expect(lignes.has("@listName")).toBe(false);
  });

  it("ne contient ni accolades ni guillemets JSON", () => {
    expect(a.texte).not.toMatch(/[{}]/);
    expect(a.texte).not.toContain('"');
    expect(a.texte).not.toContain("#text");
  });

  it("reste sous le plafond", () => {
    expect(aplatirDonnees(String(fixture("appel-offre-eforms").donnees)).length).toBeLessThanOrEqual(60_000);
  });
});

describe("aplatirDonnees", () => {
  it("ignore un identifiant UUID suivi d'un suffixe numérique", () => {
    const json = JSON.stringify({
      a: "028a8445-dc4a-4f52-b5c6-3b963e7d35c7-01",
      b: "028a8445-dc4a-4f52-b5c6-3b963e7d35c7",
      c: "Texte utile",
    });
    expect(aplatirDonnees(json)).toBe("Texte utile");
  });

  it("garde textes et nombres, ignore clés techniques et UUID", () => {
    const json = JSON.stringify({
      a: { objet: "Formation", nb: 12, ok: true },
      "@xsi:type": "xs:string",
      id: "technique",
      ref: "550e8400-e29b-41d4-a716-446655440000",
      liste: [{ d: "Accompagnement" }, "Suivi"],
    });
    const texte = aplatirDonnees(json);
    expect(texte.split("\n")).toEqual(["Formation", "12", "Accompagnement", "Suivi"]);
  });

  it("renvoie une chaîne vide pour null ou un JSON illisible", () => {
    expect(aplatirDonnees(null)).toBe("");
    expect(aplatirDonnees("{pas du json")).toBe("");
  });

  it("aplatit sans dépasser 60 000 caractères", () => {
    const json = JSON.stringify({ lignes: Array.from({ length: 5000 }, () => "x".repeat(50)) });
    const texte = aplatirDonnees(json);
    expect(texte.length).toBeLessThanOrEqual(60000);
    expect(texte.endsWith("[…]")).toBe(true);
  });

  it("ne tronque pas un texte court", () => {
    expect(aplatirDonnees(JSON.stringify({ a: "court" }))).toBe("court");
  });
});
