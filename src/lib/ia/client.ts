import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { config } from "@/lib/config";

export class ErreurIa extends Error {
  constructor(
    message: string,
    readonly motif: "refus" | "sortie_invalide" | "api" | "sans_cle",
  ) {
    super(message);
    this.name = "ErreurIa";
  }
}

/** Un appel à l'IA : consignes stables (`systeme`, mises en cache), demande variable (`utilisateur`), réponse typée. */
export type AppelIa = <T>(a: { systeme: string; utilisateur: string; schema: z.ZodType<T>; maxTokens: number }) => Promise<T>;

/**
 * Sortie structurée dont la lecture renvoie null au lieu de lever, pour tester `stop_reason` avant le contenu.
 * `echec()` donne ensuite la cause d'une lecture ratée : chemins et messages de validation seulement,
 * jamais le texte reçu (qui peut citer l'avis).
 */
function formatTolerant<T>(schema: z.ZodType<T>) {
  const format = zodOutputFormat(schema);
  let echec: string | null = null;
  return {
    format: {
      type: format.type,
      schema: format.schema,
      parse: (contenu: string): T | null => {
        let json: unknown;
        try {
          json = JSON.parse(contenu);
        } catch {
          echec = "JSON illisible (réponse tronquée ou mal formée)";
          return null;
        }
        const lu = schema.safeParse(json);
        if (lu.success) return lu.data;
        echec = lu.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`)
          .join(" ; ");
        return null;
      },
    },
    echec: () => echec,
  };
}

/** Délai d'un appel à l'API Claude, en millisecondes (le SDK compte en millisecondes). */
export const DELAI_APPEL_MS = 120_000;
/** Nouvelles tentatives du SDK après un échec réseau, un délai dépassé ou une surcharge. */
export const NOUVELLES_TENTATIVES = 2;

/**
 * Ce que l'API rapporte d'un appel qui a reçu une réponse (refus et sortie invalide compris) : modèle qui a
 * produit la réponse, et consommation (`usage.iterations` détaille chaque tentative d'un repli côté serveur).
 */
export type InfosAppel = { modele: string; usage: Anthropic.Beta.Messages.BetaUsage };

/**
 * Implémentation réelle par l'API Claude. Lève ErreurIa « sans_cle » si aucune clé n'est configurée.
 * `surReponse` (facultatif) reçoit le modèle et la consommation de chaque réponse de l'API, avant tout contrôle :
 * un refus ou une sortie invalide sont facturés. Rien n'est transmis sans réponse (réseau, 5xx).
 */
export function creerAppelIa(o?: { surReponse?: (infos: InfosAppel) => void }): AppelIa {
  const cle = config.cleIa;
  if (!cle) throw new ErreurIa("Aucune clé d'API Claude n'est configurée (ANTHROPIC_API_KEY).", "sans_cle");
  // Un appel bloqué ne doit pas tenir la collecte (et son verrou) : 120 s par tentative, 2 nouvelles tentatives.
  const client = new Anthropic({ apiKey: cle, timeout: DELAI_APPEL_MS, maxRetries: NOUVELLES_TENTATIVES });
  const modele = config.modeleIa;

  return async function appelIa<T>({ systeme, utilisateur, schema, maxTokens }: Parameters<AppelIa>[0]): Promise<T> {
    const { format, echec } = formatTolerant(schema);
    let reponse;
    try {
      reponse = await client.beta.messages.parse({
        model: modele,
        max_tokens: maxTokens,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format },
        system: [{ type: "text", text: systeme, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: utilisateur }],
      });
    } catch (e) {
      if (e instanceof Anthropic.APIError) {
        throw new ErreurIa(`Appel à l'API Claude en échec (${e.status ?? "sans statut"}) : ${e.message}`, "api");
      }
      // Toute autre exception (SDK, réseau, programmation) : un seul type d'erreur pour les appelants.
      throw new ErreurIa(`Appel à l'IA en échec : ${e instanceof Error ? e.message : String(e)}`, "api");
    }

    // Toute réponse qui porte une consommation est facturée, refus et sortie invalide compris : on la transmet d'abord.
    if (reponse.usage) o?.surReponse?.({ modele: reponse.model, usage: reponse.usage });

    if (reponse.stop_reason === "refusal") {
      const categorie = reponse.stop_details?.category ?? "non précisée";
      throw new ErreurIa(`L'IA a refusé de traiter la demande (catégorie : ${categorie}).`, "refus");
    }
    // Le type générique T ne traverse pas l'inférence du SDK ; formatTolerant garantit T ou null.
    const sortie = reponse.parsed_output as T | null;
    if (sortie === null) {
      const detail = echec() ?? "aucun texte dans la réponse";
      throw new ErreurIa(
        `Réponse de l'IA non conforme au format attendu (arrêt : ${reponse.stop_reason}) : ${detail}.`,
        "sortie_invalide",
      );
    }
    return sortie;
  };
}
