/** Client de l'API publique BOAMP (Opendatasoft). Sans clé, sans dépendance HTTP. */
import { normaliserAvis, type AvisBoamp } from "./avis";

const URL_BASE =
  "https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records";
const TAILLE_PAGE = 100;
const DECALAGE_MAX = 10_000; // limite de l'API : offset + limit <= 10 000
const ORDRE = "dateparution desc, idweb desc";
const FILTRE_NATURE = 'nature in ("APPEL_OFFRE","RECTIFICATIF")';

/**
 * Panne du BOAMP. `message` est une phrase fixe, montrable à l'utilisateur (pas de réponse, réponse en erreur,
 * réponse illisible) ; `detail` garde la cause technique, pour les journaux du serveur seulement.
 */
export class ErreurBoamp extends Error {
  constructor(
    message: string,
    readonly detail: string | null = null,
  ) {
    super(message);
    this.name = "ErreurBoamp";
  }
}

/** Plus d'avis à lire que l'API ne permet d'en paginer (10 000) : l'appelant peut se rabattre sur moins. */
export class ErreurTropDAvis extends ErreurBoamp {
  constructor(detail: string | null = null) {
    super(`Trop d'avis BOAMP à récupérer d'un coup (plus de ${DECALAGE_MAX}) : réduire la période.`, detail);
    this.name = "ErreurTropDAvis";
  }
}

const SANS_REPONSE = "L'API BOAMP n'a pas répondu. Réessayez plus tard.";
const REPONSE_EN_ERREUR = "L'API BOAMP a répondu par une erreur. Réessayez plus tard.";
const REPONSE_ILLISIBLE = "L'API BOAMP a renvoyé une réponse illisible.";

export type OptionsBoamp = { fetch?: typeof fetch; delaiMs?: number }; // défaut 20 000 ms

async function recupererPage(
  filtre: string,
  limit: number,
  offset: number,
  o: OptionsBoamp,
): Promise<{ resultats: unknown[]; total: number | null }> {
  const delaiMs = o.delaiMs ?? 20_000;
  const appeler = o.fetch ?? fetch;
  const url = new URL(URL_BASE);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("order_by", ORDRE);
  url.searchParams.set("where", filtre);

  let reponse: Response;
  try {
    reponse = await appeler(url.toString(), {
      signal: AbortSignal.timeout(delaiMs),
      headers: { Accept: "application/json" },
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new ErreurBoamp(SANS_REPONSE, `délai de ${Math.round(delaiMs / 1000)} s dépassé`);
    }
    throw new ErreurBoamp(SANS_REPONSE, `injoignable : ${e instanceof Error ? e.message : String(e)}`);
  }

  if (!reponse.ok) {
    throw new ErreurBoamp(REPONSE_EN_ERREUR, `HTTP ${reponse.status}`);
  }

  let corps: unknown;
  try {
    corps = await reponse.json();
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new ErreurBoamp(SANS_REPONSE, `délai de ${Math.round(delaiMs / 1000)} s dépassé pendant la lecture`);
    }
    throw new ErreurBoamp(REPONSE_ILLISIBLE, "corps qui n'est pas du JSON");
  }
  const resultats = (corps as { results?: unknown } | null)?.results;
  if (!Array.isArray(resultats)) {
    throw new ErreurBoamp(REPONSE_ILLISIBLE, "pas de liste de résultats");
  }
  const total = (corps as { total_count?: unknown }).total_count;
  return { resultats, total: typeof total === "number" ? total : null };
}

function versAvis(enregistrements: unknown[]): AvisBoamp[] {
  return enregistrements.map(normaliserAvis).filter((a): a is AvisBoamp => a !== null);
}

/** Pagine par pages de 100 jusqu'à `maximum` avis (ou épuisement), sans doublon d'idweb. */
async function paginer(filtre: string, maximum: number, o: OptionsBoamp): Promise<AvisBoamp[]> {
  // Une publication entre deux pages décale les offsets : un même avis peut revenir.
  const avis = new Map<string, AvisBoamp>();
  let offset = 0;
  while (offset < maximum) {
    if (offset >= DECALAGE_MAX) throw new ErreurTropDAvis(`offset ${offset}`);
    const limit = Math.min(TAILLE_PAGE, maximum - offset, DECALAGE_MAX - offset);
    const { resultats, total } = await recupererPage(filtre, limit, offset, o);
    // Dès la première page, le total annoncé dit si tout pourra être lu : inutile de paginer en vain.
    if (offset === 0 && total !== null && total > DECALAGE_MAX && maximum > DECALAGE_MAX) {
      throw new ErreurTropDAvis(`${total} avis annoncés`);
    }
    for (const a of versAvis(resultats)) if (!avis.has(a.idweb)) avis.set(a.idweb, a);
    offset += limit;
    if (resultats.length < limit) break;
    if (total !== null && offset >= total) break; // tout lu, même à exactement 10 000
  }
  return [...avis.values()];
}

/** Les `nombre` derniers avis de marché et rectificatifs, du plus récent au plus ancien. */
export function recupererDerniersAvis(nombre: number, o: OptionsBoamp = {}): Promise<AvisBoamp[]> {
  return paginer(FILTRE_NATURE, Math.max(0, Math.floor(nombre)), o);
}

/** Tous les avis de marché et rectificatifs parus à partir de `date` ("AAAA-MM-JJ"). */
export function recupererAvisDepuis(date: string, o: OptionsBoamp = {}): Promise<AvisBoamp[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Promise.reject(new ErreurBoamp(`Date invalide pour le BOAMP : « ${date} » (attendu AAAA-MM-JJ).`));
  }
  return paginer(`dateparution >= date'${date}' and ${FILTRE_NATURE}`, Infinity, o);
}

/** Un avis par son numéro (toutes natures), ou null s'il n'existe pas. */
export async function recupererAvisParIdweb(
  idweb: string,
  o: OptionsBoamp = {},
): Promise<AvisBoamp | null> {
  if (!/^[0-9A-Za-z-]+$/.test(idweb)) {
    throw new ErreurBoamp(`Numéro d'avis invalide pour le BOAMP : « ${idweb} ».`);
  }
  const { resultats } = await recupererPage(`idweb="${idweb}"`, 1, 0, o);
  return versAvis(resultats)[0] ?? null;
}
