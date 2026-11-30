/** Avis du BOAMP : normalisation d'un enregistrement de l'API et aplatissement du texte. */

export type AvisBoamp = {
  idweb: string;
  objet: string;
  client: string | null;
  dateParution: string; // "AAAA-MM-JJ"
  dateLimite: string | null; // ISO
  urlAvis: string;
  nature: string;
  etat: string | null;
  idwebOrigine: string | null; // premier élément de annonce_lie
  idwebLies: string[]; // tous les numéros de annonce_lie, dans l'ordre (rectificatif de rectificatif)
  descripteurs: string[];
  brut: Record<string, unknown>;
  texte: string; // objet + descripteurs + texte aplati de `donnees`
};

const LIMITE_TEXTE = 60_000;
const MARQUE_TRONCATURE = "[…]";
const CLES_TECHNIQUES = /^(@.*|_.*|id|uuid|idweb)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-\d+)?$/i;

function texteOuNull(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

function listeDeTextes(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string" && x.trim() !== "");
  const t = texteOuNull(v);
  return t ? [t] : [];
}

/**
 * Parcourt le JSON de `donnees` et garde les valeurs texte et nombres, une par ligne.
 * Ignore les clés techniques et les UUID. Renvoie "" si le JSON est illisible.
 * Plafonné à 60 000 caractères, troncature marquée « […] » en fin.
 */
export function aplatirDonnees(donnees: string | null): string {
  if (!donnees) return "";
  let racine: unknown;
  try {
    racine = JSON.parse(donnees);
  } catch {
    return "";
  }

  const lignes: string[] = [];
  let taille = 0;
  let tronque = false;

  const ajouter = (valeur: string) => {
    const v = valeur.trim();
    if (v === "" || UUID.test(v)) return;
    taille += v.length + (lignes.length > 0 ? 1 : 0);
    lignes.push(v);
    if (taille > LIMITE_TEXTE) tronque = true;
  };

  const parcourir = (noeud: unknown): void => {
    if (tronque) return;
    if (typeof noeud === "string") ajouter(noeud);
    else if (typeof noeud === "number" && Number.isFinite(noeud)) ajouter(String(noeud));
    else if (Array.isArray(noeud)) {
      for (const x of noeud) parcourir(x);
    } else if (noeud !== null && typeof noeud === "object") {
      for (const [cle, valeur] of Object.entries(noeud)) {
        if (!CLES_TECHNIQUES.test(cle)) parcourir(valeur);
      }
    }
  };
  parcourir(racine);

  return plafonnerTexte(lignes.join("\n"));
}

/** Plafonne un texte d'avis à 60 000 caractères, troncature marquée « […] » en fin. */
export function plafonnerTexte(texte: string): string {
  if (texte.length <= LIMITE_TEXTE) return texte;
  return texte.slice(0, LIMITE_TEXTE - MARQUE_TRONCATURE.length) + MARQUE_TRONCATURE;
}

/** Transforme un enregistrement brut de l'API ; null s'il n'a pas d'idweb. */
export function normaliserAvis(enregistrement: unknown): AvisBoamp | null {
  if (enregistrement === null || typeof enregistrement !== "object" || Array.isArray(enregistrement)) {
    return null;
  }
  const e = enregistrement as Record<string, unknown>;
  const idweb = texteOuNull(e.idweb)?.trim();
  if (!idweb) return null;

  const objet = texteOuNull(e.objet) ?? "";
  const descripteurs = listeDeTextes(e.descripteur_libelle);
  const donnees = typeof e.donnees === "string" ? e.donnees : null;
  const texte = [objet, ...descripteurs, aplatirDonnees(donnees)].filter((p) => p !== "").join("\n");
  const lies = listeDeTextes(e.annonce_lie).map((x) => x.trim());

  return {
    idweb,
    objet,
    client: texteOuNull(e.nomacheteur),
    dateParution: texteOuNull(e.dateparution) ?? "",
    dateLimite: texteOuNull(e.datelimitereponse),
    urlAvis: texteOuNull(e.url_avis) ?? `https://www.boamp.fr/pages/avis/?q=idweb:${idweb}`,
    nature: texteOuNull(e.nature) ?? "",
    etat: texteOuNull(e.etat),
    idwebOrigine: lies[0] ?? null,
    idwebLies: lies,
    descripteurs,
    brut: e,
    texte,
  };
}

/** Avis de marché ou rectificatif : les seuls que l'outil traite. */
export function estAvisATraiter(a: AvisBoamp): boolean {
  return a.nature === "APPEL_OFFRE" || a.nature === "RECTIFICATIF";
}

export function estRectificatif(a: AvisBoamp): boolean {
  return a.nature === "RECTIFICATIF" || (a.etat === "RECTIFICATIF" && a.idwebOrigine !== null);
}
