/** Comptes : création, rôle, activation (clé de service, après `exigerRole("administrateur")`). */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { estRole, LIBELLES_ROLE, type Role, type Utilisateur } from "@/lib/auth/droits";
import type { ResultatAction } from "@/lib/circuit/decision";
import { refusSiPasAdministrateur, verifier } from "./commun";
import { MOT_DE_PASSE_MIN } from "./constantes";

/** Limite de Supabase Auth (bcrypt ne lit que les 72 premiers octets). */
const MOT_DE_PASSE_MAX = 72;
const NOM_MAX = 100;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type Compte = { id: string; email: string; nom: string; role: Role; actif: boolean };

export type NouveauCompte = { email: string; nom: string; role: Role; motDePasse: string };

const REFUS_RETROGRADATION: ResultatAction = { ok: false, message: "Vous ne pouvez pas vous retirer le rôle administrateur." };
const REFUS_DESACTIVATION: ResultatAction = { ok: false, message: "Vous ne pouvez pas désactiver votre propre compte." };
const REFUS_DERNIER_ADMIN: ResultatAction = { ok: false, message: "Il faut garder au moins un administrateur actif." };
const COMPTE_DISPARU: ResultatAction = { ok: false, message: "Ce compte n'existe plus." };

/** Tous les comptes, par nom (la RLS ne laisse lire que son propre profil : clé de service). */
export async function lireComptes(client: SupabaseClient): Promise<Compte[]> {
  const lignes = verifier("lire les comptes", await client.from("profils").select("id, email, nom, role, actif").limit(1000)) ?? [];
  return lignes
    .map((l) => ({ id: l.id as string, email: l.email as string, nom: l.nom as string, role: l.role as Role, actif: l.actif as boolean }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" }) || a.email.localeCompare(b.email));
}

async function lireCompte(client: SupabaseClient, id: string): Promise<Compte | null> {
  const l = verifier("lire le compte", await client.from("profils").select("id, email, nom, role, actif").eq("id", id).maybeSingle());
  return l ? { id: l.id as string, email: l.email as string, nom: l.nom as string, role: l.role as Role, actif: l.actif as boolean } : null;
}

/** Vrai si un autre administrateur actif que `id` existe. */
async function autreAdministrateurActif(client: SupabaseClient, id: string): Promise<boolean> {
  const r = await client.from("profils").select("id").eq("role", "administrateur").eq("actif", true).neq("id", id).limit(1);
  return (verifier("compter les administrateurs", r) ?? []).length > 0;
}

/** Crée le compte d'authentification (adresse confirmée) puis son profil ; sans profil, le compte est retiré. */
export async function creerCompte(client: SupabaseClient, u: Utilisateur, saisie: NouveauCompte): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  const email = typeof saisie.email === "string" ? saisie.email.trim().toLowerCase() : "";
  const nom = typeof saisie.nom === "string" ? saisie.nom.replace(/\s+/gu, " ").trim() : "";
  const { role, motDePasse } = saisie;
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, message: "Adresse e-mail invalide." };
  if (nom === "") return { ok: false, message: "Indiquez le nom de la personne." };
  if (nom.length > NOM_MAX) return { ok: false, message: `Le nom doit tenir en ${NOM_MAX} caractères au plus.` };
  if (!estRole(role)) return { ok: false, message: "Rôle inconnu." };
  if (typeof motDePasse !== "string" || motDePasse.length < MOT_DE_PASSE_MIN) {
    return { ok: false, message: `Le mot de passe initial doit faire au moins ${MOT_DE_PASSE_MIN} caractères.` };
  }
  if (new TextEncoder().encode(motDePasse).length > MOT_DE_PASSE_MAX) {
    return { ok: false, message: `Le mot de passe initial doit faire ${MOT_DE_PASSE_MAX} caractères au plus.` };
  }

  const cree = await client.auth.admin.createUser({ email, password: motDePasse, email_confirm: true });
  if (cree.error || !cree.data.user) {
    if (cree.error?.code === "email_exists" || /already (been )?registered/i.test(cree.error?.message ?? "")) {
      return { ok: false, message: "Un compte existe déjà avec cette adresse." };
    }
    if (cree.error?.code === "weak_password") {
      return { ok: false, message: "Mot de passe initial refusé : choisissez-en un plus long ou moins courant." };
    }
    throw new Error(`Impossible de créer le compte (${cree.error?.code ?? "?"} : ${cree.error?.message ?? "aucun utilisateur renvoyé"}).`);
  }

  const id = cree.data.user.id;
  const profil = await client.from("profils").insert({ id, email, nom, role, actif: true });
  if (profil.error) {
    // Un compte sans profil ne pourrait pas se connecter à Appao : on le retire.
    const retrait = await client.auth.admin.deleteUser(id);
    throw new Error(
      `Impossible de créer le profil (${profil.error.code ?? "?"} : ${profil.error.message})` +
        (retrait.error ? ` ; le compte d'authentification ${id} n'a pas pu être retiré (${retrait.error.message}).` : "."),
    );
  }
  return { ok: true, message: `Compte créé pour ${nom} (${email}), rôle : ${LIBELLES_ROLE[role]}.` };
}

/** Change le rôle d'un compte. Interdits : se retirer soi-même le rôle administrateur, retirer le dernier administrateur actif. */
export async function changerRole(client: SupabaseClient, u: Utilisateur, id: string, role: Role): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  if (!estRole(role)) return { ok: false, message: "Rôle inconnu." };
  if (id === u.id && role !== "administrateur") return REFUS_RETROGRADATION;

  const cible = await lireCompte(client, id);
  if (!cible) return COMPTE_DISPARU;
  if (cible.role === role) return { ok: true, message: `${cible.nom} a déjà le rôle ${LIBELLES_ROLE[role]}.` };
  if (cible.role === "administrateur" && cible.actif && !(await autreAdministrateurActif(client, id))) return REFUS_DERNIER_ADMIN;

  const r = await client.from("profils").update({ role }).eq("id", id).select("id");
  if ((verifier("changer le rôle", r) ?? []).length === 0) return COMPTE_DISPARU;
  return { ok: true, message: `Nouveau rôle de ${cible.nom} : ${LIBELLES_ROLE[role]}.` };
}

/** Désactive un compte actif (il perd tout accès) ou réactive un compte désactivé. */
export async function basculerCompte(client: SupabaseClient, u: Utilisateur, id: string): Promise<ResultatAction> {
  const refus = refusSiPasAdministrateur(u);
  if (refus) return refus;
  if (id === u.id) return REFUS_DESACTIVATION;

  const cible = await lireCompte(client, id);
  if (!cible) return COMPTE_DISPARU;
  if (cible.actif && cible.role === "administrateur" && !(await autreAdministrateurActif(client, id))) return REFUS_DERNIER_ADMIN;

  const r = await client.from("profils").update({ actif: !cible.actif }).eq("id", id).eq("actif", cible.actif).select("id");
  if ((verifier("modifier le compte", r) ?? []).length === 0) return { ok: false, message: "Ce compte vient d'être modifié. Rechargez la page." };
  return { ok: true, message: cible.actif ? `Compte de ${cible.nom} désactivé.` : `Compte de ${cible.nom} réactivé.` };
}
