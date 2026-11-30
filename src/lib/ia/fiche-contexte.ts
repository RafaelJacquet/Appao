/** Fiche contexte : les trois couches (socle, règles apprises, décisions récentes) assemblées en texte. */

/** `origineIdweb` : numéro de l'avis dont le NO-GO a produit la règle (absent du texte envoyé à l'IA). */
export type RegleApprise = { id: number; texte: string; origineIdweb?: string | null };

/** `idweb` : numéro de l'avis décidé (absent du texte envoyé à l'IA ; sert à exclure une décision reprise). */
export type DecisionRecente =
  | { sens: "go"; idweb?: string; objet: string; client: string | null; classement: "peut_faire" | "peut_apprendre" }
  | { sens: "no_go"; idweb?: string; client: string | null; raison: string };

export type FicheContexte = { socle: string; regles: RegleApprise[]; decisions: DecisionRecente[] };

const LIBELLES_CLASSEMENT = { peut_faire: "peut faire", peut_apprendre: "peut apprendre" } as const;

function acheteur(client: string | null): string {
  return client?.trim() || "acheteur non précisé";
}

function ligneDecision(d: DecisionRecente): string {
  return d.sens === "go"
    ? `- GO (${LIBELLES_CLASSEMENT[d.classement]}) : ${d.objet.trim()} (${acheteur(d.client)})`
    : `- NO-GO : ${d.raison.trim()} (${acheteur(d.client)})`;
}

/**
 * Assemble la fiche en un texte stable : même fiche, même texte, à l'octet près,
 * pour que la mise en cache de l'API serve d'une offre à l'autre.
 * Règles triées par id croissant ; décisions dans l'ordre reçu (du plus récent au plus ancien).
 */
export function assemblerFiche(f: FicheContexte): string {
  const regles = [...f.regles].sort((a, b) => a.id - b.id);
  const blocRegles =
    regles.length === 0
      ? "Aucune règle apprise pour l'instant."
      : regles.map((r) => `[règle ${r.id}] ${r.texte.trim()}`).join("\n");
  const blocDecisions =
    f.decisions.length === 0 ? "Aucune décision pour l'instant." : f.decisions.map(ligneDecision).join("\n");

  return [
    "## Ce que fait FrenchFlair",
    f.socle.trim(),
    "",
    "## Règles apprises",
    "Chaque règle vient d'une décision NO-GO de l'expert ; son numéro est indiqué entre crochets. Elle ne s'applique que si l'avis remplit clairement et littéralement sa condition.",
    blocRegles,
    "",
    "## Décisions récentes de l'expert",
    "Ces décisions sont des exemples du jugement de l'expert, pas des règles : à elles seules, elles ne suffisent pas à écarter une offre.",
    blocDecisions,
  ].join("\n");
}
