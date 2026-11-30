import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attendreCollectes,
  CLE_ARRET_SERVEUR,
  CLE_COLLECTES_EN_COURS,
  installerArretServeur,
  interrompreCollectes,
  nbCollectesEnCours,
  suivreCollecte,
} from "./arret-serveur";

const nettoyer = () => {
  const g = globalThis as Record<symbol, unknown>;
  delete g[CLE_ARRET_SERVEUR];
  delete g[CLE_COLLECTES_EN_COURS];
};
beforeEach(nettoyer);
afterEach(() => {
  nettoyer();
  vi.useRealTimers();
});

/** Processus simulé : émetteur d'évènements, `exit` espionné. Next y a déjà posé son gestionnaire de SIGTERM et SIGINT. */
function processus() {
  const p = new EventEmitter() as EventEmitter & { exit: ReturnType<typeof vi.fn> };
  p.exit = vi.fn();
  const next = vi.fn();
  p.on("SIGTERM", next);
  p.on("SIGINT", next);
  return { p, next };
}

function installer(p: EventEmitter) {
  const lignes: string[] = [];
  const r = installerArretServeur({ proc: p as never, journal: (m) => void lignes.push(m) });
  return { r, lignes };
}

const laisserPasser = () => new Promise((ok) => setImmediate(ok));

describe("registre des collectes en cours", () => {
  it("compte les collectes suivies et attend la fin de toutes", async () => {
    const fin1 = suivreCollecte(1, async () => {});
    const fin2 = suivreCollecte(2, async () => {});
    expect(nbCollectesEnCours()).toBe(2);
    let finies = false;
    const attente = attendreCollectes().then(() => void (finies = true));
    fin1();
    await laisserPasser();
    expect(finies).toBe(false);
    fin2();
    fin2(); // sans effet la seconde fois
    await attente;
    expect(finies).toBe(true);
    expect(nbCollectesEnCours()).toBe(0);
  });

  it("n'attend rien quand aucune collecte ne tourne", async () => {
    await expect(attendreCollectes()).resolves.toBeUndefined();
  });

  it("interrompt chaque collecte, même si l'une échoue ou ne répond pas", async () => {
    const vues: number[] = [];
    suivreCollecte(1, async () => void vues.push(1));
    suivreCollecte(2, async () => {
      throw new Error("base injoignable");
    });
    suivreCollecte(3, () => new Promise(() => {})); // ne répond jamais : la limite de temps tranche
    await interrompreCollectes(20);
    expect(vues).toEqual([1]);
  });

  it("vit sur globalThis : le rechargement d'un module garde les mêmes collectes", () => {
    suivreCollecte(7, async () => {});
    expect((globalThis as Record<symbol, { collectes: Map<number, unknown> }>)[CLE_COLLECTES_EN_COURS].collectes.has(7)).toBe(true);
  });
});

describe("installerArretServeur", () => {
  it("ne s'installe qu'une fois par processus", () => {
    const { p } = processus();
    expect(installer(p).r).toBe(true);
    expect(installer(p).r).toBe(false);
    expect(p.listenerCount("SIGTERM")).toBe(1);
    expect(p.listenerCount("SIGINT")).toBe(1);
  });

  it("sans collecte : passe le signal à Next tout de suite, puis force la sortie 3 s plus tard si le processus vit encore", () => {
    vi.useFakeTimers();
    const { p, next } = processus();
    const { lignes } = installer(p);
    p.emit("SIGTERM", "SIGTERM");
    expect(next).toHaveBeenCalledWith("SIGTERM");
    vi.advanceTimersByTime(2_900);
    expect(p.exit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(p.exit).toHaveBeenCalledWith(0);
    expect(lignes.at(-1)).toBe("Arrêt forcé : le serveur ne s'était pas terminé 3 s après le signal (SIGTERM).");
  });

  it("garde le traitement de SIGINT par Next, avec le même délai", () => {
    vi.useFakeTimers();
    const { p, next } = processus();
    installer(p);
    p.emit("SIGINT", "SIGINT");
    expect(next).toHaveBeenCalledWith("SIGINT");
    vi.advanceTimersByTime(3_100);
    expect(p.exit).toHaveBeenCalledWith(0);
  });

  it("avec une collecte en cours : la laisse finir, puis passe le signal à Next", async () => {
    const { p, next } = processus();
    const { lignes } = installer(p);
    const fin = suivreCollecte(4, async () => {});
    p.emit("SIGTERM", "SIGTERM");
    expect(lignes).toEqual(["Arrêt demandé : la collecte en cours se termine d'abord."]);
    await laisserPasser();
    expect(next).not.toHaveBeenCalled();
    expect(p.exit).not.toHaveBeenCalled();
    fin();
    await laisserPasser();
    expect(next).toHaveBeenCalledWith("SIGTERM");
  });

  it("second signal pendant l'attente : ferme la collecte en échec et sort tout de suite", async () => {
    const { p, next } = processus();
    const { lignes } = installer(p);
    const interrompre = vi.fn(async () => {});
    suivreCollecte(4, interrompre);
    p.emit("SIGTERM", "SIGTERM");
    p.emit("SIGTERM", "SIGTERM");
    await vi.waitFor(() => expect(p.exit).toHaveBeenCalledWith(0));
    expect(interrompre).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
    expect(lignes.at(-1)).toBe("Second signal : la collecte en cours est fermée en échec, arrêt immédiat.");
  });

  it("second signal après le relais à Next : sortie immédiate", () => {
    vi.useFakeTimers();
    const { p } = processus();
    installer(p);
    p.emit("SIGTERM", "SIGTERM");
    p.emit("SIGINT", "SIGINT");
    expect(p.exit).toHaveBeenCalledWith(0);
  });

  it("sans gestionnaire de Next (gestion manuelle) : sortie forcée au bout du délai", () => {
    vi.useFakeTimers();
    const p = new EventEmitter() as EventEmitter & { exit: ReturnType<typeof vi.fn> };
    p.exit = vi.fn();
    installer(p);
    p.emit("SIGTERM", "SIGTERM");
    vi.advanceTimersByTime(3_100);
    expect(p.exit).toHaveBeenCalledWith(0);
  });
});
