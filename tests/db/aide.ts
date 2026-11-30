import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Role = "administrateur" | "validateur" | "lecteur";

const MOT_DE_PASSE = "mot-de-passe-de-test-appao";
const OPTIONS = { auth: { persistSession: false, autoRefreshToken: false } };

function variable(nom: string): string {
  const valeur = process.env[nom];
  if (!valeur) throw new Error(`Variable ${nom} absente : lancer Supabase local et la reporter dans .env.local.`);
  return valeur;
}

/** Comptes créés par `clientConnecte`, supprimés par `nettoyer`. */
const comptesCrees: string[] = [];

/** Client avec la clé de service : contourne la RLS. */
export function clientService(): SupabaseClient {
  return createClient(variable("NEXT_PUBLIC_SUPABASE_URL"), variable("SUPABASE_SERVICE_ROLE_KEY"), OPTIONS);
}

/** Client avec la clé publique, sans session (visiteur non connecté). */
export function clientAnonyme(): SupabaseClient {
  return createClient(variable("NEXT_PUBLIC_SUPABASE_URL"), variable("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), OPTIONS);
}

/** Crée un compte de test du rôle voulu (profil actif) et renvoie un client connecté avec ce compte. */
export async function clientConnecte(role: Role): Promise<SupabaseClient> {
  const service = clientService();
  const email = `test-${role}-${randomUUID()}@appao.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: MOT_DE_PASSE, email_confirm: true });
  if (error || !data.user) throw new Error(`Création du compte de test impossible : ${error?.message}`);
  comptesCrees.push(data.user.id);

  const profil = await service.from("profils").insert({ id: data.user.id, email, nom: `Test ${role}`, role });
  if (profil.error) throw new Error(`Création du profil de test impossible : ${profil.error.message}`);

  const client = clientAnonyme();
  const connexion = await client.auth.signInWithPassword({ email, password: MOT_DE_PASSE });
  if (connexion.error) throw new Error(`Connexion du compte de test impossible : ${connexion.error.message}`);
  return client;
}

/** Supprime les comptes de test créés (les profils suivent par cascade). */
export async function nettoyer(): Promise<void> {
  const service = clientService();
  while (comptesCrees.length > 0) {
    const id = comptesCrees.pop() as string;
    const { error } = await service.auth.admin.deleteUser(id);
    if (error) throw new Error(`Suppression du compte de test impossible : ${error.message}`);
  }
}

/** Offre minimale valide, pour les tests. */
export function offreMinimale(idweb: string) {
  return {
    idweb,
    objet: `Offre de test ${idweb}`,
    avis: {},
    texte_avis: "Texte de l'avis de test",
    statut: "a_decider",
  };
}
