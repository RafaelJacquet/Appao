import "server-only";

export type Config = {
  supabaseUrl: string;
  supabaseClePublique: string;
  supabaseCleService: string;
  cleIa: string | null;
  modeleIa: string;
  seuilConfiance: number;
  planificateurActif: boolean;
  /** Durée maximale d'une collecte, en minutes : passé ce délai, plus d'appel à l'IA. */
  dureeMaxCollecteMin: number;
};

const MODELE_PAR_DEFAUT = "claude-opus-5-5";
const SEUIL_PAR_DEFAUT = 60;
const DUREE_MAX_PAR_DEFAUT = 60;

function obligatoire(env: Record<string, string | undefined>, nom: string): string {
  const valeur = env[nom]?.trim();
  if (!valeur) throw new Error(`Configuration incomplète : la variable ${nom} est absente ou vide.`);
  return valeur;
}

function seuil(brut: string | undefined): number {
  const valeur = brut?.trim();
  if (!valeur) return SEUIL_PAR_DEFAUT;
  const nombre = Number(valeur);
  if (!Number.isFinite(nombre) || nombre < 0 || nombre > 100) {
    throw new Error("Configuration invalide : APPAO_SEUIL_CONFIANCE doit être un nombre entre 0 et 100.");
  }
  return nombre;
}

function dureeMax(brut: string | undefined): number {
  const valeur = brut?.trim();
  if (!valeur) return DUREE_MAX_PAR_DEFAUT;
  const nombre = Number(valeur);
  if (!Number.isInteger(nombre) || nombre < 1) {
    throw new Error("Configuration invalide : APPAO_DUREE_MAX_COLLECTE_MIN doit être un nombre entier de minutes, au moins 1.");
  }
  return nombre;
}

/** Lit et valide la configuration depuis un jeu de variables d'environnement (fonction pure). */
export function lireConfig(env: Record<string, string | undefined>): Config {
  return Object.freeze({
    supabaseUrl: obligatoire(env, "NEXT_PUBLIC_SUPABASE_URL"),
    supabaseClePublique: obligatoire(env, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    supabaseCleService: obligatoire(env, "SUPABASE_SERVICE_ROLE_KEY"),
    cleIa: env.ANTHROPIC_API_KEY?.trim() || null,
    modeleIa: env.APPAO_MODELE_IA?.trim() || MODELE_PAR_DEFAUT,
    seuilConfiance: seuil(env.APPAO_SEUIL_CONFIANCE),
    planificateurActif: !["0", "false", "non"].includes(env.APPAO_PLANIFICATEUR?.trim().toLowerCase() ?? ""),
    dureeMaxCollecteMin: dureeMax(env.APPAO_DUREE_MAX_COLLECTE_MIN),
  });
}

let enCache: Config | undefined;
const lire = (): Config => (enCache ??= lireConfig(process.env));

/**
 * Configuration de l'application, figée. Évaluée à la première lecture d'un champ
 * (et non à l'import) pour que `next build` passe sans variables Supabase.
 * Le Proxy ne définit que l'accès par propriété (`config.x`) et refuse toute écriture ;
 * il n'est pas énumérable (pas de `Object.keys(config)` ni de spread) : utiliser `lireConfig`.
 */
export const config: Config = new Proxy({} as Config, {
  get: (_cible, propriete) => Reflect.get(lire(), propriete),
  has: (_cible, propriete) => Reflect.has(lire(), propriete),
  set: () => false,
  defineProperty: () => false,
  deleteProperty: () => false,
});
