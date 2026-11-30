import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abonnerSignauxArret, CLE_PLANIFICATEUR, demarrerPlanificateur, prochaineCollecte } from "./planificateur";

describe("prochaineCollecte", () => {
  it("donne 7h00 le jour même avant 7h00 (27/11 06h30 Paris)", () => {
    expect(prochaineCollecte(new Date("2026-11-27T05:30:00Z")).toISOString()).toBe("2026-11-27T06:00:00.000Z");
  });

  it("donne 19h00 à 7h00 pile", () => {
    expect(prochaineCollecte(new Date("2026-11-27T06:00:00Z")).toISOString()).toBe("2026-11-27T18:00:00.000Z");
  });

  it("donne 7h00 le lendemain à 23h00", () => {
    expect(prochaineCollecte(new Date("2026-11-27T22:00:00Z")).toISOString()).toBe("2026-11-28T06:00:00.000Z");
  });

  it("tient compte du passage à l'heure d'été (28/03/2027)", () => {
    // 28/03 01h00 Paris (heure d'hiver) : 7h00 est alors en heure d'été, soit 05h00 UTC.
    expect(prochaineCollecte(new Date("2027-03-28T00:00:00Z")).toISOString()).toBe("2027-03-28T05:00:00.000Z");
    // 28/03 10h00 Paris (heure d'été) : 19h00 Paris = 17h00 UTC.
    expect(prochaineCollecte(new Date("2027-03-28T08:00:00Z")).toISOString()).toBe("2027-03-28T17:00:00.000Z");
  });

  it("tient compte du passage à l'heure d'hiver (31/10/2027)", () => {
    // 30/10 20h00 Paris (heure d'été) : 31/10 7h00 en heure d'hiver = 06h00 UTC.
    expect(prochaineCollecte(new Date("2027-10-30T18:00:00Z")).toISOString()).toBe("2027-10-31T06:00:00.000Z");
  });
});

describe("demarrerPlanificateur", () => {
  const supprimerDrapeau = () => {
    delete (globalThis as Record<symbol, unknown>)[CLE_PLANIFICATEUR];
  };
  beforeEach(supprimerDrapeau);
  afterEach(supprimerDrapeau);

  function montage(lancer: () => Promise<unknown> = async () => undefined) {
    const planifications: { expr: string; fn: () => void; o: { timezone: string }; arreter: ReturnType<typeof vi.fn> }[] = [];
    const lignes: string[] = [];
    const arrets: ((signal: string) => void)[] = [];
    const d = {
      planifier: (expr: string, fn: () => void, o: { timezone: string }) => {
        const arreter = vi.fn();
        planifications.push({ expr, fn, o, arreter });
        return { arreter };
      },
      lancer,
      journal: (m: string) => void lignes.push(m),
      surArret: (arreter: (signal: string) => void) => void arrets.push(arreter),
    };
    return { d, planifications, lignes, arrets };
  }
  const laisserPasser = () => new Promise((r) => setTimeout(r, 0));

  it("planifie exactement une fois « 0 7,19 * * * » à l'heure de Paris et journalise le démarrage", () => {
    const { d, planifications, lignes } = montage();
    expect(demarrerPlanificateur(d)).toBe(true);
    expect(planifications).toHaveLength(1);
    expect(planifications[0].expr).toBe("0 7,19 * * *");
    expect(planifications[0].o).toEqual({ timezone: "Europe/Paris" });
    expect(lignes).toEqual(["Collecte automatique planifiée à 7h et 19h (heure de Paris)."]);
  });

  it("renvoie false au second appel du même processus, sans rien planifier ni journaliser", () => {
    const premier = montage();
    expect(demarrerPlanificateur(premier.d)).toBe(true);
    const second = montage();
    expect(demarrerPlanificateur(second.d)).toBe(false);
    expect(second.planifications).toHaveLength(0);
    expect(second.lignes).toHaveLength(0);
  });

  it("réessaie au second appel si planifier a levé", () => {
    const { d, planifications } = montage();
    expect(() =>
      demarrerPlanificateur({
        ...d,
        planifier: () => {
          throw new Error("expression refusée");
        },
      }),
    ).toThrow("expression refusée");
    expect(demarrerPlanificateur(d)).toBe(true);
    expect(planifications).toHaveLength(1);
  });

  it("journalise l'exception de lancer sans la laisser remonter", async () => {
    const { d, planifications, lignes } = montage(async () => {
      throw new Error("base injoignable");
    });
    demarrerPlanificateur(d);
    expect(() => planifications[0].fn()).not.toThrow();
    await laisserPasser();
    expect(lignes.at(-1)).toBe("Collecte automatique : erreur imprévue (base injoignable).");
  });

  it("journalise aussi une exception synchrone de lancer", async () => {
    const { d, planifications, lignes } = montage(() => {
      throw new Error("oups");
    });
    demarrerPlanificateur(d);
    expect(() => planifications[0].fn()).not.toThrow();
    await laisserPasser();
    expect(lignes.at(-1)).toBe("Collecte automatique : erreur imprévue (oups).");
  });

  const SANS_IA = { iaAppels: 0, iaJetonsEntree: 0, iaJetonsSortie: 0, iaJetonsCacheLus: 0, iaJetonsCacheEcrits: 0, coutUsd: 0, coutPartiel: false };

  it("journalise le bilan d'une collecte réussie, coût de l'IA compris", async () => {
    const bilan = {
      nbRecus: 40,
      nbNouveaux: 12,
      nbEcartesMots: 8,
      nbEcartesIa: 2,
      nbRetenus: 2,
      nbEnAttente: 0,
      nbRectificatifs: 1,
      ...SANS_IA,
      iaAppels: 4,
      iaJetonsEntree: 9_000,
      iaJetonsSortie: 1_200,
      coutUsd: 0.43,
    };
    const { d, planifications, lignes } = montage(async () => ({ ok: true, idCollecte: 3, bilan, avertissement: null }));
    demarrerPlanificateur(d);
    planifications[0].fn();
    await laisserPasser();
    expect(lignes.at(-1)).toBe(
      "Collecte automatique terminée : 40 avis reçus, 12 nouveaux, 8 écartés par mots-clés, 2 écartés par l'IA, 2 à décider, 0 en attente, 1 rectificatif. " +
        "Coût du tri par l'IA : 0,43\u00a0$.",
    );
  });

  it("ajoute l'avertissement d'une collecte réussie", async () => {
    const bilan = { nbRecus: 0, nbNouveaux: 0, nbEcartesMots: 0, nbEcartesIa: 0, nbRetenus: 0, nbEnAttente: 0, nbRectificatifs: 0, ...SANS_IA };
    const { d, planifications, lignes } = montage(async () => ({ ok: true, idCollecte: 3, bilan, avertissement: "Clé IA absente." }));
    demarrerPlanificateur(d);
    planifications[0].fn();
    await laisserPasser();
    expect(lignes.at(-1)).toMatch(/ Coût du tri par l'IA : 0\u00a0\$\. Avertissement : Clé IA absente\.$/);
  });

  it("traite « déjà en cours » comme une information, pas comme une erreur", async () => {
    const { d, planifications, lignes } = montage(async () => ({ ok: false, motif: "deja_en_cours", message: "Une collecte est déjà en cours." }));
    demarrerPlanificateur(d);
    planifications[0].fn();
    await laisserPasser();
    expect(lignes.at(-1)).toBe("Collecte automatique ignorée : une collecte est déjà en cours.");
  });

  it("journalise le motif et le message d'un échec", async () => {
    const { d, planifications, lignes } = montage(async () => ({ ok: false, motif: "boamp", message: "BOAMP injoignable." }));
    demarrerPlanificateur(d);
    planifications[0].fn();
    await laisserPasser();
    expect(lignes.at(-1)).toBe("Collecte automatique échouée (boamp) : BOAMP injoignable.");
  });
});

describe("arrêt du planificateur", () => {
  const supprimerDrapeau = () => {
    delete (globalThis as Record<symbol, unknown>)[CLE_PLANIFICATEUR];
  };
  beforeEach(supprimerDrapeau);
  afterEach(supprimerDrapeau);

  function montage() {
    const arreter = vi.fn();
    const lignes: string[] = [];
    const arrets: ((signal: string) => void)[] = [];
    const d = {
      planifier: () => ({ arreter }),
      lancer: async () => undefined,
      journal: (m: string) => void lignes.push(m),
      surArret: (fn: (signal: string) => void) => void arrets.push(fn),
    };
    return { d, arreter, lignes, arrets };
  }

  it("au signal d'arrêt, arrête la tâche planifiée une seule fois et le journalise", () => {
    const { d, arreter, lignes, arrets } = montage();
    demarrerPlanificateur(d);
    expect(arrets).toHaveLength(1);
    expect(arreter).not.toHaveBeenCalled();
    arrets[0]("SIGTERM");
    arrets[0]("SIGINT");
    expect(arreter).toHaveBeenCalledTimes(1);
    expect(lignes.at(-1)).toBe("Collecte automatique arrêtée (SIGTERM).");
    expect(lignes.filter((l) => l.includes("arrêtée"))).toHaveLength(1);
  });

  it("libère le drapeau du processus une fois arrêté : un nouveau démarrage replanifie", () => {
    const premier = montage();
    demarrerPlanificateur(premier.d);
    premier.arrets[0]("SIGINT");
    const second = montage();
    expect(demarrerPlanificateur(second.d)).toBe(true);
  });

  it("n'écoute pas les signaux quand il ne démarre pas (déjà planifié, rechargement à chaud)", () => {
    demarrerPlanificateur(montage().d);
    const second = montage();
    expect(demarrerPlanificateur(second.d)).toBe(false);
    expect(second.arrets).toHaveLength(0);
  });

  it("journalise un échec de l'arrêt sans lever", () => {
    const { d, arrets, lignes } = montage();
    demarrerPlanificateur({
      ...d,
      planifier: () => ({
        arreter: () => {
          throw new Error("tâche introuvable");
        },
      }),
    });
    expect(() => arrets[0]("SIGTERM")).not.toThrow();
    expect(lignes.at(-1)).toBe("Collecte automatique : arrêt incomplet (tâche introuvable).");
  });
});

describe("abonnerSignauxArret", () => {
  /** Processus simulé : émetteur d'évènements, `kill` espionné. */
  function processus() {
    const p = new EventEmitter() as EventEmitter & { pid: number; kill: ReturnType<typeof vi.fn> };
    p.pid = 4242;
    p.kill = vi.fn();
    return p;
  }

  it("écoute SIGTERM et SIGINT, et appelle l'arrêt une seule fois avec le signal reçu", () => {
    const p = processus();
    const arreter = vi.fn();
    abonnerSignauxArret(arreter, p as never);
    expect(p.listenerCount("SIGTERM")).toBe(1);
    expect(p.listenerCount("SIGINT")).toBe(1);
    p.emit("SIGTERM", "SIGTERM");
    p.emit("SIGINT", "SIGINT");
    expect(arreter).toHaveBeenCalledTimes(1);
    expect(arreter).toHaveBeenCalledWith("SIGTERM");
    expect(p.listenerCount("SIGTERM") + p.listenerCount("SIGINT")).toBe(0);
  });

  it("laisse Next terminer le processus quand il écoute aussi le signal", () => {
    const p = processus();
    const next = vi.fn();
    p.on("SIGTERM", next);
    abonnerSignauxArret(vi.fn(), p as never);
    p.emit("SIGTERM", "SIGTERM");
    expect(next).toHaveBeenCalled();
    expect(p.kill).not.toHaveBeenCalled();
  });

  it("rend au processus son arrêt par défaut quand personne d'autre n'écoute le signal", () => {
    const p = processus();
    abonnerSignauxArret(vi.fn(), p as never);
    p.emit("SIGINT", "SIGINT");
    expect(p.kill).toHaveBeenCalledWith(4242, "SIGINT");
  });
});
