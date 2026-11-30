// Tarifs de l'API Claude relevés en novembre 2026 : à mettre à jour dans la table TARIFS ci-dessous quand ils changent.

/** Jetons consommés, par sorte de facturation. `jetonsEntree` : entrée non mise en cache. */
export type ConsommationJetons = {
  jetonsEntree: number;
  jetonsSortie: number;
  jetonsCacheLus: number;
  jetonsCacheEcrits: number;
};

/** Dollars par million de jetons. */
export type Tarif = { entree: number; sortie: number; cacheLu: number };

/**
 * Par identifiant exact de modèle : les modèles configurables, puis les modèles de repli côté serveur
 * (`fallbacks: "default"`), qui peuvent servir une réponse refusée par le modèle demandé.
 *
 * Haiku 5.5 : le tarif passe à 0,50 / 2,50 $ par million au-delà de 100 000 jetons d'entrée par requête ;
 * la table l'ignore (les requêtes d'Appao restent loin en dessous).
 */
export const TARIFS: Readonly<Record<string, Tarif>> = {
  "claude-opus-5-5": { entree: 4, sortie: 20, cacheLu: 0.2 },
  "claude-sonnet-5-5": { entree: 2, sortie: 10, cacheLu: 0.1 },
  "claude-haiku-5-5": { entree: 0.1, sortie: 0.5, cacheLu: 0.01 },
  // Modèles de repli. Lecture de cache estimée : un dixième du tarif d'entrée (règle générale de la
  // documentation de l'API, sans tarif propre à ces modèles dans la référence consultée).
  "claude-opus-5": { entree: 5, sortie: 25, cacheLu: 0.5 }, // lecture de cache estimée
  "claude-opus-4-8": { entree: 5, sortie: 25, cacheLu: 0.5 }, // lecture de cache estimée
  "claude-sonnet-5": { entree: 2, sortie: 10, cacheLu: 0.2 }, // lecture de cache estimée
};

/** L'écriture en cache (cache de 5 minutes) est facturée 1,25 fois le tarif d'entrée. */
export const FACTEUR_ECRITURE_CACHE = 1.25;

const MILLION = 1_000_000;

/** Tarif d'un modèle ; un identifiant suivi d'une date de version (« …-20261101 ») prend celui du modèle. */
function tarifDe(modele: string): Tarif | null {
  return TARIFS[modele] ?? TARIFS[modele.replace(/-\d{8}$/, "")] ?? null;
}

/** Coût en dollars d'une consommation sur un modèle ; null si le modèle n'est pas dans la table. */
export function coutUsd(modele: string, c: ConsommationJetons): number | null {
  const t = tarifDe(modele);
  if (!t) return null;
  return (
    (c.jetonsEntree * t.entree +
      c.jetonsSortie * t.sortie +
      c.jetonsCacheLus * t.cacheLu +
      c.jetonsCacheEcrits * t.entree * FACTEUR_ECRITURE_CACHE) /
    MILLION
  );
}
