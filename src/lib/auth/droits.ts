// Droits par rôle : fonctions pures, utilisables côté serveur comme côté client.

export type Role = "administrateur" | "validateur" | "lecteur";

export type Utilisateur = { id: string; email: string; nom: string; role: Role };

export type EntreeDeNavigation = { href: string; libelle: string };

const ROLES: readonly Role[] = ["administrateur", "validateur", "lecteur"];

/** Libellé d'un rôle tel que l'interface l'affiche. */
export const LIBELLES_ROLE: Record<Role, string> = {
  administrateur: "Administrateur",
  validateur: "Validateur",
  lecteur: "Lecteur",
};

/** Vrai si la valeur est un rôle connu d'Appao. */
export function estRole(valeur: unknown): valeur is Role {
  return typeof valeur === "string" && (ROLES as readonly string[]).includes(valeur);
}

/** Décider GO / NO-GO : administrateur et validateur. */
export function peutDecider(role: Role): boolean {
  return role === "administrateur" || role === "validateur";
}

/** Administrer (collecte, mots-clés, comptes…) : administrateur seulement. */
export function peutAdministrer(role: Role): boolean {
  return role === "administrateur";
}

const ENTREES_COMMUNES: readonly EntreeDeNavigation[] = [
  { href: "/a-decider", libelle: "À décider" },
  { href: "/retenues", libelle: "Retenues" },
  { href: "/ecartees", libelle: "Écartées" },
  { href: "/tableau-de-bord", libelle: "Tableau de bord" },
];

/** Entrées de la navigation principale, dans l'ordre d'affichage. */
export function entreesDeNavigation(role: Role): EntreeDeNavigation[] {
  const entrees = ENTREES_COMMUNES.map((entree) => ({ ...entree }));
  if (peutAdministrer(role)) entrees.push({ href: "/admin/collecte", libelle: "Administration" });
  return entrees;
}
