/** Planification des collectes automatiques : 7h00 et 19h00, heure de Paris. */
import { phraseCout } from "@/lib/admin/phrases-collecte";
import type { ResultatCollecte } from "@/lib/circuit/collecte";

/** Heures de collecte, heure de Paris, dans l'ordre. */
export const HEURES_COLLECTE = [7, 19] as const;

const composantesParis = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Heure murale de Paris d'un instant, exprimée comme si elle était UTC (en millisecondes). */
function murParis(instant: Date): number {
  const p = Object.fromEntries(composantesParis.formatToParts(instant).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
}

/** Instant correspondant à une heure murale de Paris (`mur` exprimée comme UTC). */
function depuisMurParis(mur: number): Date {
  // Deux corrections suffisent : le décalage de Paris ne varie qu'entre +1 h et +2 h.
  let instant = mur - (murParis(new Date(mur)) - mur);
  instant = mur - (murParis(new Date(instant)) - instant);
  return new Date(instant);
}

/** Prochaine collecte automatique strictement après `maintenant` : 7h00 ou 19h00 à Paris. */
export function prochaineCollecte(maintenant: Date): Date {
  const mur = murParis(maintenant);
  const jour = mur - (mur % 86_400_000);
  for (const decalage of [0, 1]) {
    for (const heure of HEURES_COLLECTE) {
      const candidat = depuisMurParis(jour + decalage * 86_400_000 + heure * 3_600_000);
      if (candidat.getTime() > maintenant.getTime()) return candidat;
    }
  }
  throw new Error("Prochaine collecte introuvable."); // inatteignable
}

/** Drapeau posé sur `globalThis` : le rechargement à chaud réévalue les modules, pas le processus. */
export const CLE_PLANIFICATEUR = Symbol.for("appao.planificateur");

/** Tâche planifiée (node-cron : `destroy()`), à arrêter quand le processus s'arrête. */
export type TachePlanifiee = { arreter: () => unknown };

export type DependancesPlanificateur = {
  planifier: (expr: string, fn: () => void, o: { timezone: string }) => TachePlanifiee;
  lancer: () => Promise<unknown>;
  journal: (m: string) => void;
  /** Abonne `arreter` aux signaux d'arrêt du processus (voir `abonnerSignauxArret`). */
  surArret: (arreter: (signal: string) => void) => void;
};

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/** Une ligne de journal pour le résultat d'une collecte (sans secret). Une forme inattendue ne lève pas. */
function ligneResultat(r: unknown): string {
  const x = r as Partial<ResultatCollecte> | null | undefined;
  if (x?.ok === true && x.bilan) {
    const b = x.bilan;
    const ligne =
      `Collecte automatique terminée : ${pluriel(b.nbRecus, "avis reçu", "avis reçus")}, ${pluriel(b.nbNouveaux, "nouveau", "nouveaux")}, ` +
      `${pluriel(b.nbEcartesMots, "écarté", "écartés")} par mots-clés, ${pluriel(b.nbEcartesIa, "écarté", "écartés")} par l'IA, ` +
      `${b.nbRetenus} à décider, ${b.nbEnAttente} en attente, ${pluriel(b.nbRectificatifs, "rectificatif", "rectificatifs")}. ` +
      `${phraseCout(b)}.`;
    return x.avertissement ? `${ligne} Avertissement : ${x.avertissement}` : ligne;
  }
  if (x?.ok === false) {
    if (x.motif === "deja_en_cours") return "Collecte automatique ignorée : une collecte est déjà en cours.";
    return `Collecte automatique échouée (${x.motif ?? "inconnu"}) : ${x.message ?? "sans message"}`;
  }
  return "Collecte automatique : résultat inattendu.";
}

/**
 * Planifie les collectes de 7h00 et 19h00 (Paris). Renvoie `false` si le planificateur tourne déjà
 * dans ce processus. Une erreur de `lancer` est journalisée et n'arrête jamais le planificateur.
 */
export function demarrerPlanificateur(d: DependancesPlanificateur): boolean {
  const global = globalThis as Record<symbol, unknown>;
  if (global[CLE_PLANIFICATEUR]) return false;
  const tache = d.planifier(
    "0 7,19 * * *",
    () => {
      void (async () => {
        try {
          d.journal(ligneResultat(await d.lancer()));
        } catch (e) {
          d.journal(`Collecte automatique : erreur imprévue (${e instanceof Error ? e.message : "cause inconnue"}).`);
        }
      })();
    },
    { timezone: "Europe/Paris" },
  );
  global[CLE_PLANIFICATEUR] = true; // après une planification réussie : un échec permet de réessayer
  d.journal("Collecte automatique planifiée à 7h et 19h (heure de Paris).");

  // À l'arrêt du serveur, la tâche est détruite : son minuteur ne retient plus le processus.
  let arrete = false;
  d.surArret((signal) => {
    if (arrete) return;
    arrete = true;
    delete global[CLE_PLANIFICATEUR];
    try {
      void Promise.resolve(tache.arreter()).catch(() => {});
      d.journal(`Collecte automatique arrêtée (${signal}).`);
    } catch (e) {
      d.journal(`Collecte automatique : arrêt incomplet (${e instanceof Error ? e.message : "cause inconnue"}).`);
    }
  });
  return true;
}

export const SIGNAUX_ARRET = ["SIGTERM", "SIGINT"] as const;
type SignalArret = (typeof SIGNAUX_ARRET)[number];

/** Ce que `abonnerSignauxArret` utilise du processus (le vrai : `process`). */
export type ProcessusSignaux = Pick<NodeJS.Process, "once" | "off" | "listenerCount" | "kill" | "pid">;

/**
 * Appelle `arreter` au premier SIGTERM ou SIGINT, une seule fois. N'arrête pas le processus lui-même :
 * `next start` écoute aussi ces signaux, ferme le serveur puis quitte. Si personne d'autre n'écoute le
 * signal (gestion manuelle par NEXT_MANUAL_SIG_HANDLE, par exemple), le signal est renvoyé au processus
 * pour lui rendre son arrêt par défaut : écouter un signal ne doit jamais empêcher de s'arrêter.
 */
export function abonnerSignauxArret(arreter: (signal: SignalArret) => void, proc: ProcessusSignaux): void {
  const auSignal = (signal: SignalArret) => {
    for (const s of SIGNAUX_ARRET) proc.off(s, auSignal);
    arreter(signal);
    if (proc.listenerCount(signal) === 0) proc.kill(proc.pid, signal);
  };
  for (const s of SIGNAUX_ARRET) proc.once(s, auSignal);
}
