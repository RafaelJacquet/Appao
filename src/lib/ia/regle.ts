/** Transformation d'une justification de NO-GO en règle apprise. */
import type { AppelIa } from "./client";
import type { RegleApprise } from "./fiche-contexte";
import { schemaRegle } from "./schemas";

const MAX_TOKENS_REGLE = 1000;
const LONGUEUR_MAX_REGLE = 200;
const DEBUT_REGLE = "Écarter si";

export type DecisionNoGo = {
  phrase: string;
  objet: string;
  client: string | null;
  resume: string | null;
  socle?: string; // ce que fait le cabinet, pour ne jamais écarter une de ses prestations
};

const CONSIGNES_REGLE = `Tu aides le cabinet de conseil FrenchFlair à trier les avis d'appels d'offres publics. Quand l'expert du cabinet refuse une offre (NO-GO), il écrit une phrase de justification. Ton rôle est d'en tirer une règle courte que l'IA de tri appliquera ensuite aux prochains avis : une offre qui remplit la condition de la règle sera écartée sans que l'expert la voie. Une règle trop large ferait donc disparaître de bonnes offres ; dans le doute, mieux vaut une règle étroite, ou pas de règle du tout.

La règle tient en une phrase et commence par « Écarter si ». Elle doit valoir pour d'autres avis que celui-ci, tout en restant fidèle à la justification de l'expert :
- reprends ce qu'il dit, sans ajouter de condition ni élargir à des cas voisins qu'il n'a pas mentionnés ;
- parmi les formulations possibles, choisis la plus étroite ;
- ne propose jamais une règle qui écarterait une prestation que le cabinet fait (voir ce que fait FrenchFlair, quand c'est précisé ci-dessous) ;
- une règle peut viser un acheteur précis seulement si la justification de l'expert vise explicitement cet acheteur.

Réponds avec « regle » à null dans deux cas :
- la justification ne se généralise pas (par exemple « pas le temps cette semaine » ou une raison propre à ce seul avis) ;
- une règle existante dit déjà la même chose.`;

function consignes(socle: string | undefined): string {
  const texte = socle?.trim();
  return texte ? `${CONSIGNES_REGLE}\n\n# Ce que fait FrenchFlair\n\n${texte}` : CONSIGNES_REGLE;
}

function texteUtilisateur(e: DecisionNoGo, regles: RegleApprise[]): string {
  const existantes =
    regles.length === 0
      ? "Aucune règle apprise pour l'instant."
      : [...regles].sort((a, b) => a.id - b.id).map((r) => `[règle ${r.id}] ${r.texte.trim()}`).join("\n");
  return [
    "Offre refusée :",
    `Objet : ${e.objet}`,
    `Acheteur : ${e.client ?? "non précisé"}`,
    ...(e.resume ? [`Résumé : ${e.resume}`] : []),
    "",
    `Justification de l'expert : ${e.phrase}`,
    "",
    "Règles déjà apprises :",
    existantes,
  ].join("\n");
}

/**
 * Propose une règle « Écarter si … » tirée d'un NO-GO, ou null si rien de généralisable ni de nouveau.
 * Une proposition vide, trop longue ou qui ne commence pas par « Écarter si » est rejetée (null).
 */
export async function deduireRegle(
  e: DecisionNoGo,
  reglesExistantes: RegleApprise[],
  appel: AppelIa,
): Promise<string | null> {
  const { regle } = await appel({
    systeme: consignes(e.socle),
    utilisateur: texteUtilisateur(e, reglesExistantes),
    schema: schemaRegle,
    maxTokens: MAX_TOKENS_REGLE,
  });
  const texte = regle?.trim() ?? "";
  if (texte.length > LONGUEUR_MAX_REGLE || !texte.startsWith(DEBUT_REGLE)) return null;
  return texte;
}
