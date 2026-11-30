/**
 * Arrêt du serveur et collectes en cours.
 *
 * Next ferme le serveur sur SIGTERM et SIGINT, puis quitte ; mais il peut rester bloqué (connexions encore
 * actives, travail différé par `after()`), et il n'attend pas une collecte lancée par le planificateur.
 * Règles : sans collecte en cours, le signal passe à Next et la sortie est forcée 3 s plus tard si le
 * processus vit encore ; avec une collecte en cours, on attend sa fin avant de passer le signal à Next ;
 * un second signal ferme la collecte en échec (verrou libéré) et sort tout de suite.
 *
 * Le registre et le drapeau d'installation vivent sur `globalThis` : le rechargement à chaud réévalue les
 * modules, pas le processus.
 */

export const CLE_COLLECTES_EN_COURS = Symbol.for("appao.collectesEnCours");
export const CLE_ARRET_SERVEUR = Symbol.for("appao.arretServeur");

/** Délai laissé à Next pour s'arrêter proprement avant la sortie forcée. */
export const DELAI_ARRET_MS = 3_000;
/** Délai laissé à la fermeture en échec des collectes interrompues (écriture en base). */
const DELAI_INTERRUPTION_MS = 5_000;
const SIGNAUX = ["SIGTERM", "SIGINT"] as const;
type Signal = (typeof SIGNAUX)[number];

type Registre = { collectes: Map<number, () => Promise<void>>; attentes: Set<() => void> };

function registre(): Registre {
  const g = globalThis as Record<symbol, unknown>;
  return (g[CLE_COLLECTES_EN_COURS] ??= { collectes: new Map(), attentes: new Set() }) as Registre;
}

/**
 * Inscrit une collecte en cours dans le processus, avec de quoi l'interrompre (fermeture en échec).
 * Renvoie la fonction à appeler à sa fin (idempotente).
 */
export function suivreCollecte(idCollecte: number, interrompre: () => Promise<void>): () => void {
  const r = registre();
  r.collectes.set(idCollecte, interrompre);
  let finie = false;
  return () => {
    if (finie) return;
    finie = true;
    r.collectes.delete(idCollecte);
    if (r.collectes.size === 0) {
      for (const reveiller of r.attentes) reveiller();
      r.attentes.clear();
    }
  };
}

export function nbCollectesEnCours(): number {
  return registre().collectes.size;
}

/** Se résout quand plus aucune collecte ne tourne dans le processus. */
export function attendreCollectes(): Promise<void> {
  const r = registre();
  if (r.collectes.size === 0) return Promise.resolve();
  return new Promise((ok) => r.attentes.add(ok));
}

/** Ferme en échec toutes les collectes en cours, sans attendre plus de `delaiMs` ; n'échoue jamais. */
export async function interrompreCollectes(delaiMs = DELAI_INTERRUPTION_MS): Promise<void> {
  const fermetures = [...registre().collectes.values()].map((interrompre) => Promise.resolve().then(interrompre).catch(() => {}));
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.all(fermetures), new Promise((ok) => (minuteur = setTimeout(ok, delaiMs)))]);
  clearTimeout(minuteur);
}

/** Ce que l'arrêt utilise du processus (le vrai : `process`). */
export type ProcessusArret = Pick<NodeJS.Process, "on" | "listeners" | "removeListener" | "exit">;

/**
 * Prend en main SIGTERM et SIGINT, une seule fois par processus. Les gestionnaires déjà posés (ceux de Next)
 * sont retirés et appelés au bon moment : tout de suite sans collecte en cours, après la fin des collectes
 * sinon. Les gestionnaires posés ensuite (arrêt du planificateur) reçoivent le signal normalement.
 * Renvoie false si l'arrêt était déjà installé.
 */
export function installerArretServeur(o: { proc: ProcessusArret; journal: (m: string) => void; delaiMs?: number }): boolean {
  const g = globalThis as Record<symbol, unknown>;
  if (g[CLE_ARRET_SERVEUR]) return false;
  g[CLE_ARRET_SERVEUR] = true;
  const { proc, journal } = o;
  const delaiMs = o.delaiMs ?? DELAI_ARRET_MS;

  const suivants = new Map<Signal, ((...a: unknown[]) => void)[]>();
  for (const s of SIGNAUX) {
    const deja = proc.listeners(s) as ((...a: unknown[]) => void)[];
    suivants.set(s, deja);
    for (const l of deja) proc.removeListener(s, l);
  }

  let phase: "active" | "attente" | "relaye" | "interruption" = "active";

  const relayer = (signal: Signal) => {
    phase = "relaye";
    for (const l of suivants.get(signal) ?? []) {
      try {
        l(signal);
      } catch (e) {
        journal(`Arrêt du serveur : erreur du gestionnaire de ${signal} (${e instanceof Error ? e.message : "cause inconnue"}).`);
      }
    }
    // Filet : si Next ne termine pas le processus (connexions encore ouvertes, travail différé…), on sort.
    const minuteur = setTimeout(() => {
      journal(`Arrêt forcé : le serveur ne s'était pas terminé ${delaiMs / 1000} s après le signal (${signal}).`);
      proc.exit(0);
    }, delaiMs);
    minuteur.unref?.();
  };

  const surSignal = (signal: Signal) => {
    if (phase === "active") {
      if (nbCollectesEnCours() === 0) return relayer(signal);
      phase = "attente";
      journal("Arrêt demandé : la collecte en cours se termine d'abord.");
      void attendreCollectes().then(() => {
        if (phase === "attente") relayer(signal);
      });
      return;
    }
    if (phase === "attente") {
      phase = "interruption";
      journal("Second signal : la collecte en cours est fermée en échec, arrêt immédiat.");
      void interrompreCollectes().finally(() => proc.exit(0));
      return;
    }
    if (phase === "relaye") {
      journal("Second signal : arrêt immédiat.");
      proc.exit(0);
    }
  };

  for (const s of SIGNAUX) proc.on(s, surSignal);
  return true;
}
