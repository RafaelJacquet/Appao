import { describe, expect, it, vi } from "vitest";
import type { AppelIa } from "./client";
import { deduireRegle } from "./regle";

const decision = {
  phrase: "On ne fait pas de travaux, seulement du conseil.",
  objet: "Réfection de la toiture du gymnase",
  client: "Commune de Vannes",
  resume: "La commune cherche une entreprise pour refaire la toiture du gymnase.",
};
const existantes = [{ id: 4, texte: "Écarter si le délai de réponse est inférieur à 10 jours." }];

function simuler(reponse: unknown) {
  return vi.fn(async () => reponse) as unknown as AppelIa & ReturnType<typeof vi.fn>;
}

describe("deduireRegle", () => {
  it("renvoie la règle proposée", async () => {
    const appel = simuler({ regle: "  Écarter si le marché porte sur des travaux.  " });
    await expect(deduireRegle(decision, existantes, appel)).resolves.toBe(
      "Écarter si le marché porte sur des travaux.",
    );
    const args = appel.mock.calls[0][0] as Parameters<AppelIa>[0];
    expect(args.maxTokens).toBe(1000);
    expect(args.utilisateur).toContain(decision.phrase);
    expect(args.utilisateur).toContain(decision.objet);
    expect(args.utilisateur).toContain(decision.client);
    expect(`${args.systeme}\n${args.utilisateur}`).toContain(existantes[0].texte);
  });

  it("renvoie null quand l'IA dit null", async () => {
    await expect(deduireRegle(decision, existantes, simuler({ regle: null }))).resolves.toBeNull();
  });

  it("renvoie null quand la proposition est vide ou dépasse 200 caractères", async () => {
    await expect(deduireRegle(decision, existantes, simuler({ regle: "   " }))).resolves.toBeNull();
    const longue = `Écarter si ${"a".repeat(190)}`;
    expect(longue.length).toBeGreaterThan(200);
    await expect(deduireRegle(decision, existantes, simuler({ regle: longue }))).resolves.toBeNull();
    const limite = `Écarter si ${"a".repeat(189)}`;
    expect(limite.length).toBe(200);
    await expect(deduireRegle(decision, existantes, simuler({ regle: limite }))).resolves.toBe(limite);
  });

  it("renvoie null quand la proposition ne commence pas par « Écarter si »", async () => {
    for (const regle of ["Refuser les marchés de travaux.", "Les marchés de travaux sont à écarter.", "écarter si travaux"]) {
      await expect(deduireRegle(decision, existantes, simuler({ regle }))).resolves.toBeNull();
    }
  });

  it("insère le socle dans la consigne quand il est fourni", async () => {
    const socle = "FrenchFlair fait du conseil en diversité et inclusion, handicap, QVCT.";
    const avecSocle = simuler({ regle: null });
    await deduireRegle({ ...decision, socle }, existantes, avecSocle);
    const systeme = (avecSocle.mock.calls[0][0] as Parameters<AppelIa>[0]).systeme;
    expect(systeme).toContain(socle);

    const sansSocle = simuler({ regle: null });
    await deduireRegle(decision, existantes, sansSocle);
    const systemeSans = (sansSocle.mock.calls[0][0] as Parameters<AppelIa>[0]).systeme;
    expect(systemeSans).not.toContain(socle);
    expect(systemeSans).toContain("Écarter si");
  });
});
