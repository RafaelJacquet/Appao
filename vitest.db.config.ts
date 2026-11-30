import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

// Ces tests tournent sur la base locale, qui est aussi la seule base d'Appao : refus sans accord explicite.
if (process.env.APPAO_TESTS_DESTRUCTIFS !== "1") {
  console.error(
    [
      "Tests de base refusés : ils effacent les offres, les offres écartées, les règles apprises et l'historique",
      "des collectes de la base Supabase locale (les comptes, les mots-clés et le socle sont conservés).",
      "Sauvegardez d'abord la base si elle sert pour de vrai (voir « Sauvegarder la base locale » dans le README),",
      "puis lancez : APPAO_TESTS_DESTRUCTIFS=1 npm run test:db",
    ].join("\n"),
  );
  process.exit(1);
}

// Les tests d'intégration lisent l'URL et les clés de Supabase local dans `.env.local`.
// Seules les trois variables Supabase sont transmises aux tests.
const NOMS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"];

function lireEnvLocal(): Record<string, string> {
  let brut = "";
  try {
    brut = readFileSync(new URL("./.env.local", import.meta.url), "utf8");
  } catch {
    return {};
  }
  const tout = parseEnv(brut);
  return Object.fromEntries(NOMS.filter((nom) => tout[nom]).map((nom) => [nom, tout[nom] as string]));
}

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/db/**/*.test.ts"],
    env: lireEnvLocal(),
    // Les fichiers partagent la même base : pas d'exécution en parallèle.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` lève une erreur hors d'un composant serveur : bouchon vide pour les tests.
      "server-only": fileURLToPath(new URL("./tests/bouchon-server-only.ts", import.meta.url)),
    },
  },
});
