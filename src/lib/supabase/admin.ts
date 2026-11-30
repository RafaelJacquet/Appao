import "server-only";
import { createClient } from "@supabase/supabase-js";
import { config } from "@/lib/config";

/**
 * Client Supabase à clé de service : contourne la RLS. Réservé au serveur, et toujours
 * après une vérification de droits (`exigerUtilisateur` / `exigerRole`).
 */
export function clientAdmin() {
  return createClient(config.supabaseUrl, config.supabaseCleService, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
