/** Cumul de la consommation de l'IA pendant une collecte : jetons, nombre d'appels et coût en dollars. */
import { coutUsd, type ConsommationJetons } from "./tarifs";

export type ConsommationIa = ConsommationJetons & {
  appels: number;
  /** Coût cumulé ; null s'il n'est pas mesuré. */
  coutUsd: number | null;
  /** Vrai si une partie de la consommation n'a pas pu être chiffrée : `coutUsd` est alors un minimum. */
  coutPartiel: boolean;
};

/** Collecte dont la consommation n'est pas mesurée : aucun appel compté, coût inconnu. */
export const CONSOMMATION_NON_MESUREE: Readonly<ConsommationIa> = Object.freeze({
  appels: 0,
  jetonsEntree: 0,
  jetonsSortie: 0,
  jetonsCacheLus: 0,
  jetonsCacheEcrits: 0,
  coutUsd: null,
  coutPartiel: false,
});

/** Collecte qui ne pouvait rien consommer (pas d'IA) : coût mesuré, nul. */
export const CONSOMMATION_NULLE: Readonly<ConsommationIa> = Object.freeze({ ...CONSOMMATION_NON_MESUREE, coutUsd: 0 });

/** Compteurs de jetons, tels que l'API les rend (de premier niveau ou par itération). */
type Jetons = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

/** Une tentative d'un repli côté serveur (`usage.iterations`) : `model` est absent d'une compaction, nul possible ailleurs. */
type Iteration = Jetons & { type?: string; model?: string | null };

/** Forme de `usage` renvoyée par l'API. */
type Usage = Jetons & { iterations?: Iteration[] | null };

/** Jetons d'un bloc, ou null si l'entrée ou la sortie ne sont pas lisibles. */
function lireJetons(j: Jetons): ConsommationJetons | null {
  if (typeof j.input_tokens !== "number" || typeof j.output_tokens !== "number") return null;
  return {
    jetonsEntree: j.input_tokens,
    jetonsSortie: j.output_tokens,
    jetonsCacheLus: j.cache_read_input_tokens ?? 0,
    jetonsCacheEcrits: j.cache_creation_input_tokens ?? 0,
  };
}

/**
 * Compteur d'une collecte. `surReponse` se branche sur `creerAppelIa({ surReponse })` : chaque réponse de l'API
 * compte un appel. Sans repli, la consommation de premier niveau est chiffrée au tarif du modèle de la réponse.
 * Après un repli côté serveur, le premier niveau ne couvre que la tentative finale : on chiffre alors chaque
 * entrée de `usage.iterations` au tarif de son propre modèle. Une tentative au modèle absent de la table, sans
 * modèle ou sans consommation lisible rend le coût partiel (un minimum), sans rien interrompre.
 */
export function creerCompteurIa(): {
  surReponse: (infos: { modele: string; usage: Usage }) => void;
  consommation: () => ConsommationIa;
} {
  const cumul: ConsommationIa = { ...CONSOMMATION_NULLE };

  function ajouter(modele: string | null | undefined, bloc: Jetons): void {
    const j = lireJetons(bloc);
    if (!j) {
      cumul.coutPartiel = true;
      return;
    }
    cumul.jetonsEntree += j.jetonsEntree;
    cumul.jetonsSortie += j.jetonsSortie;
    cumul.jetonsCacheLus += j.jetonsCacheLus;
    cumul.jetonsCacheEcrits += j.jetonsCacheEcrits;
    const cout = modele ? coutUsd(modele, j) : null;
    if (cout === null) cumul.coutPartiel = true;
    else cumul.coutUsd = (cumul.coutUsd ?? 0) + cout;
  }

  return {
    surReponse({ modele, usage }) {
      cumul.appels++;
      const iterations = usage.iterations ?? [];
      if (iterations.length === 0) ajouter(modele, usage);
      else for (const it of iterations) ajouter(it.model, it);
    },
    consommation: () => ({ ...cumul }),
  };
}
