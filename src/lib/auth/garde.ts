import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { clientServeur } from "@/lib/supabase/serveur";
import { estRole, type Role, type Utilisateur } from "./droits";

export type { Role, Utilisateur } from "./droits";

/**
 * Utilisateur connecté, ou null s'il n'y a pas de session valide, pas de profil,
 * ou si le compte est désactivé. Mis en cache le temps d'une requête.
 */
export const utilisateurCourant = cache(async (): Promise<Utilisateur | null> => {
  const supabase = await clientServeur();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;

  const { data: profil } = await supabase
    .from("profils")
    .select("id, email, nom, role, actif")
    .eq("id", user.id)
    .maybeSingle();
  if (!profil || !profil.actif || !estRole(profil.role)) return null;

  return { id: profil.id, email: profil.email, nom: profil.nom, role: profil.role };
});

/** Utilisateur connecté et actif ; sinon, redirection vers la page de connexion. */
export async function exigerUtilisateur(): Promise<Utilisateur> {
  const utilisateur = await utilisateurCourant();
  if (!utilisateur) redirect("/connexion");
  return utilisateur;
}

/** Utilisateur dont le rôle figure dans la liste ; sinon, redirection vers « À décider ». */
export async function exigerRole(...roles: Role[]): Promise<Utilisateur> {
  const utilisateur = await exigerUtilisateur();
  if (!roles.includes(utilisateur.role)) redirect("/a-decider");
  return utilisateur;
}
