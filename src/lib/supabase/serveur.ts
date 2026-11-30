import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { config } from "@/lib/config";

/**
 * Client Supabase de la requête en cours : la session vient des cookies, les lectures
 * sont soumises à la RLS. Un client neuf par appel, jamais partagé entre requêtes.
 */
export async function clientServeur() {
  const magasin = await cookies();
  return createServerClient(config.supabaseUrl, config.supabaseClePublique, {
    cookies: {
      getAll: () => magasin.getAll(),
      setAll: (aEcrire) => {
        try {
          for (const { name, value, options } of aEcrire) magasin.set(name, value, options);
        } catch {
          // Appelé depuis un composant serveur : l'écriture de cookies y est interdite.
          // Le proxy rafraîchit la session à chaque requête, on peut l'ignorer ici.
        }
      },
    },
  });
}
