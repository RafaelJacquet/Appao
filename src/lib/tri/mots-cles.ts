/** Filtre par mots-clés : correspondance en mot entier sur des formes normalisées. */

/**
 * Même règle que la colonne `mot_normalise` : minuscules, sans accents ni ligatures,
 * ponctuation, apostrophes et tirets remplacés par une espace, espaces réduites et rognées.
 */
export function normaliser(texte: string): string {
  return texte
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function echapper(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Expression régulière d'un mot-clé normalisé, ou null s'il est vide. */
function compiler(motNormalise: string): RegExp | null {
  if (motNormalise === "") return null;
  const corps = motNormalise
    .split(" ")
    .map((m) => `${echapper(m)}(?:s|x|e|es)?`)
    .join(" ");
  return new RegExp(`(?:^| )${corps}(?: |$)`, "u");
}

/** Mots de la banque trouvés dans le texte, dans leur graphie d'origine, sans doublon. */
export function trouverMots(texte: string, mots: string[]): string[] {
  const cible = normaliser(texte);
  if (cible === "") return [];
  const vus = new Set<string>();
  const trouves: string[] = [];
  for (const mot of mots) {
    const forme = normaliser(mot);
    if (vus.has(forme)) continue;
    const re = compiler(forme);
    if (re && re.test(cible)) {
      vus.add(forme);
      trouves.push(mot);
    }
  }
  return trouves;
}
