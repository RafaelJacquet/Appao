import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` lève une erreur hors d'un composant serveur : bouchon vide pour les tests.
      "server-only": fileURLToPath(new URL("./tests/bouchon-server-only.ts", import.meta.url)),
    },
  },
});
