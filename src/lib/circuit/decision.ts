/** Décisions humaines sur une offre « à décider » : GO, NO-GO (qui produit une règle apprise), annulation d'un GO. */
import { ErreurIa, type AppelIa } from "@/lib/ia/client";
import { deduireRegle } from "@/lib/ia/regle";
import type { Depot } from "./depot";
import type { Offre } from "./types";

export type ResultatAction = { ok: true; message: string } | { ok: false; message: string };

const PHRASE_MIN = 10;
const PHRASE_MAX = 300;
const MESSAGE_PHRASE_COURTE = "Écrivez une phrase de justification (10 caractères au moins).";
const MESSAGE_PHRASE_LONGUE = "Raccourcissez la phrase de justification (300 caractères au plus).";
const MESSAGE_DEJA_DECIDEE = "Cette offre a déjà été décidée.";

/** Espaces rognées et réduites à une seule (retours à la ligne compris). */
export function nettoyerPhrase(phrase: string): string {
  return phrase.replace(/\s+/g, " ").trim();
}

/** Raison d'un refus quand l'offre n'est plus (ou pas encore) « à décider ». Lecture pour le message seulement. */
async function refusNonADecider(depot: Depot, idweb: string): Promise<ResultatAction> {
  const o = await depot.lireOffre(idweb);
  if (o?.statut === "en_attente_tri") return { ok: false, message: "Cette offre n'est pas encore triée." };
  if (!o && !(await depot.lireEcart(idweb))) return { ok: false, message: "Offre introuvable." };
  return { ok: false, message: MESSAGE_DEJA_DECIDEE };
}

/** GO : l'offre « à décider » passe en « retenue », avec l'auteur et la date. */
export async function deciderGo(
  depot: Depot,
  e: { idweb: string; par: string; maintenant: Date },
): Promise<ResultatAction> {
  const maj: Partial<Offre> = { statut: "retenue", decidePar: e.par, decideLe: e.maintenant.toISOString() };
  if (!(await depot.deciderSiADecider(e.idweb, maj))) return refusNonADecider(depot, e.idweb);
  return { ok: true, message: "GO enregistré : l'offre est dans « Retenues »." };
}

/**
 * NO-GO : la règle est déduite d'abord (l'offre est encore complète), puis l'offre est écartée
 * si elle est toujours « à décider », puis la règle est créée. Seul l'appel qui a effectivement
 * écarté l'offre crée la règle : deux NO-GO simultanés donnent un écart et une règle.
 * Une IA absente ou en panne n'empêche pas la décision, enregistrée alors sans règle.
 *
 * Fenêtre connue, non corrigée (reportée) : A lit l'offre « à décider » et interroge l'IA ; pendant ce
 * temps B la passe en NO-GO puis C la reprend (elle redevient « à décider », marquée reprise) ;
 * l'écriture conditionnelle de A aboutit alors, sur une offre qui n'est plus celle qu'il a lue.
 * La fermer exigerait un numéro de version sur les offres (écriture conditionnée à la version lue).
 */
export async function deciderNoGo(
  depot: Depot,
  appelIa: AppelIa | null,
  e: { idweb: string; phrase: string; par: string },
): Promise<ResultatAction & { regle?: string | null }> {
  const phrase = nettoyerPhrase(e.phrase);
  if (phrase.length < PHRASE_MIN) return { ok: false, message: MESSAGE_PHRASE_COURTE };
  if (phrase.length > PHRASE_MAX) return { ok: false, message: MESSAGE_PHRASE_LONGUE };

  const offre = await depot.lireOffre(e.idweb);
  if (offre?.statut !== "a_decider") return refusNonADecider(depot, e.idweb);

  // 1. Règle déduite pendant que l'offre est encore complète.
  let regle: string | null = null;
  let sansRegle: string | null = null; // raison de l'absence de règle due à l'IA
  if (appelIa === null) {
    sansRegle = "Clé d'API Claude absente";
  } else {
    try {
      const fiche = await depot.lireFiche();
      regle = await deduireRegle(
        { phrase, objet: offre.objet, client: offre.client, resume: offre.resume, socle: fiche.socle },
        fiche.regles,
        appelIa,
      );
    } catch (err) {
      if (!(err instanceof ErreurIa)) throw err;
      if (err.motif === "sans_cle") {
        sansRegle = "Clé d'API Claude absente";
      } else {
        console.error(`NO-GO sur l'offre ${e.idweb} : la règle n'a pas pu être déduite.`, err);
        sansRegle = "L'IA n'a pas répondu";
      }
    }
  }

  // 2. Écart conditionné au statut : une autre décision prise entre-temps l'emporte.
  const ecartee = await depot.ecarterSiStatut(
    { idweb: e.idweb, motif: "no_go", client: offre.client, raison: phrase, regleId: null, confiance: null, decidePar: e.par },
    "a_decider",
  );
  if (!ecartee) return refusNonADecider(depot, e.idweb);

  // 3. Règle créée seulement par l'appel qui a écarté l'offre. Son échec n'annule pas le NO-GO.
  if (regle !== null) {
    try {
      await depot.creerRegle({
        texte: regle,
        origineIdweb: e.idweb,
        origineClient: offre.client,
        originePhrase: phrase,
        creePar: e.par,
      });
    } catch (err) {
      console.error(`NO-GO sur l'offre ${e.idweb} : la règle « ${regle} » n'a pas pu être enregistrée.`, err);
      return { ok: true, regle: null, message: "Le NO-GO est enregistré, mais la règle n'a pas pu l'être." };
    }
    return { ok: true, regle, message: `NO-GO enregistré. Règle apprise : « ${regle} »` };
  }
  const message = sansRegle
    ? `NO-GO enregistré. ${sansRegle} : aucune règle n'a été tirée de cette phrase.`
    : "NO-GO enregistré. Aucune règle n'a été tirée de cette phrase.";
  return { ok: true, regle: null, message };
}

/** Annule un GO : l'offre « retenue » revient « à décider », sans auteur ni date de décision. */
export async function annulerGo(depot: Depot, e: { idweb: string }): Promise<ResultatAction> {
  if (!(await depot.annulerGoSiRetenue(e.idweb))) return { ok: false, message: "Cette offre n'est pas retenue." };
  return { ok: true, message: "GO annulé : l'offre revient dans « À décider »." };
}
