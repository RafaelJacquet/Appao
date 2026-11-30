"use server";

import { redirect } from "next/navigation";
import { clientServeur } from "@/lib/supabase/serveur";

export type EtatConnexion = { erreur: string | null };

const IDENTIFIANTS_INCORRECTS = "E-mail ou mot de passe incorrect.";
const COMPTE_DESACTIVE = "Ce compte est désactivé. Contactez l'administrateur.";
const ECHEC_TECHNIQUE = "La connexion a échoué. Réessayez dans un instant.";

export async function connecter(_etat: EtatConnexion, donnees: FormData): Promise<EtatConnexion> {
  const email = String(donnees.get("email") ?? "").trim();
  const motDePasse = String(donnees.get("mot_de_passe") ?? "");
  if (!email || !motDePasse) return { erreur: IDENTIFIANTS_INCORRECTS };

  const supabase = await clientServeur();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: motDePasse });
  if (error || !data.user) {
    // 4xx : identifiants refusés ; au-delà, le service d'authentification ne répond pas.
    const refus = error?.status !== undefined && error.status >= 400 && error.status < 500;
    return { erreur: refus || !error ? IDENTIFIANTS_INCORRECTS : ECHEC_TECHNIQUE };
  }

  const { data: profil, error: erreurProfil } = await supabase
    .from("profils")
    .select("actif")
    .eq("id", data.user.id)
    .maybeSingle();
  if (erreurProfil) {
    await supabase.auth.signOut();
    return { erreur: ECHEC_TECHNIQUE };
  }
  // Pas de profil : le compte n'a pas accès à Appao, on le traite comme désactivé.
  if (!profil?.actif) {
    await supabase.auth.signOut();
    return { erreur: COMPTE_DESACTIVE };
  }

  redirect("/a-decider");
}

export async function deconnecter(): Promise<void> {
  const supabase = await clientServeur();
  await supabase.auth.signOut();
  redirect("/connexion");
}
