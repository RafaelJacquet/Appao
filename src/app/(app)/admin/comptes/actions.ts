"use server";

import { revalidatePath } from "next/cache";
import { executerAdmin, idCompteValide } from "@/lib/admin/commun";
import { basculerCompte, changerRole, creerCompte, type NouveauCompte } from "@/lib/admin/comptes";
import type { Role } from "@/lib/auth/droits";
import { exigerRole } from "@/lib/auth/garde";
import type { ResultatAction } from "@/lib/circuit/decision";
import { clientAdmin } from "@/lib/supabase/admin";

const REFUS_ID: ResultatAction = { ok: false, message: "Compte invalide." };

/** Crée un compte (adresse confirmée d'office) avec son mot de passe initial et son rôle. */
export async function actionCreerCompte(saisie: NouveauCompte): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const { email, nom, role, motDePasse } = saisie ?? ({} as NouveauCompte);
  const r = await executerAdmin("Création de compte", () => creerCompte(clientAdmin(), utilisateur, { email, nom, role, motDePasse }));
  revalidatePath("/admin/comptes");
  return r;
}

/** Change le rôle d'un compte (jamais le sien vers un rôle inférieur). */
export async function actionChangerRole(id: string, role: Role): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const cible = idCompteValide(id);
  if (!cible) return REFUS_ID;
  const r = await executerAdmin("Changement de rôle", () => changerRole(clientAdmin(), utilisateur, cible, role));
  revalidatePath("/admin/comptes");
  return r;
}

/** Désactive ou réactive un compte (jamais le sien). */
export async function actionBasculerCompte(id: string): Promise<ResultatAction> {
  const utilisateur = await exigerRole("administrateur");
  const cible = idCompteValide(id);
  if (!cible) return REFUS_ID;
  const r = await executerAdmin("Activation de compte", () => basculerCompte(clientAdmin(), utilisateur, cible));
  revalidatePath("/admin/comptes");
  return r;
}
