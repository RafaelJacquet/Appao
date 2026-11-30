/** Circuit de collecte : BOAMP, filtre par mots-clés, tri par l'IA, rangement par le dépôt. */
import { estAvisATraiter, estRectificatif, plafonnerTexte, type AvisBoamp } from "@/lib/boamp/avis";
import { ErreurBoamp, ErreurTropDAvis } from "@/lib/boamp/client";
import { ErreurIa, type AppelIa } from "@/lib/ia/client";
import { CONSOMMATION_NON_MESUREE, CONSOMMATION_NULLE, type ConsommationIa } from "@/lib/ia/consommation";
import type { FicheContexte } from "@/lib/ia/fiche-contexte";
import { trierOffre } from "@/lib/ia/tri";
import { trouverMots } from "@/lib/tri/mots-cles";
import type { Depot } from "./depot";
import type { BilanCollecte, Ecart, Offre } from "./types";

export type Dependances = {
  depot: Depot;
  boamp: Pick<typeof import("@/lib/boamp/client"), "recupererDerniersAvis" | "recupererAvisDepuis">;
  appelIa: AppelIa | null;
  maintenant: () => Date;
  parallelisme?: number; // défaut 4
  /**
   * Consommation de l'IA depuis le début de la collecte (le compteur branché sur `appelIa`), lue à chaque
   * progression et à la fermeture. Absente : zéro appel compté ; coût de 0 sans IA (rien n'a pu coûter),
   * inconnu sinon.
   */
  consommationIa?: () => ConsommationIa;
  /**
   * Durée maximale de la collecte (défaut : 60 minutes), sur l'horloge `maintenant`. Passé ce délai, plus rien
   * n'est envoyé à l'IA : les offres restantes attendent la collecte suivante, et l'avertissement le dit.
   */
  dureeMaxMs?: number;
  /**
   * Suivi des collectes en cours dans le processus (arrêt du serveur) : appelé une fois la collecte ouverte avec
   * de quoi l'interrompre (fermeture en échec, bilan courant), il renvoie la fonction à appeler à la fin.
   */
  suivi?: (idCollecte: number, interrompre: () => Promise<void>) => () => void;
};

export type ResultatCollecte =
  | { ok: true; idCollecte: number; bilan: BilanCollecte; avertissement: string | null }
  | { ok: false; motif: "deja_en_cours" | "boamp" | "sans_mots_cles" | "interne"; message: string };

const NB_DERNIERS = 300;
const VERROU_PERIME_MS = 30 * 60_000;
const PARALLELISME_PAR_DEFAUT = 4;
const ESSAIS_RECTIFICATIF = 5;
const DUREE_MAX_MS = 60 * 60_000;
export const MESSAGE_INTERROMPUE = "Collecte interrompue par l'arrêt du serveur.";
const MESSAGE_INTERNE = "Erreur interne pendant la collecte. Le détail est dans les journaux du serveur.";
const MESSAGE_SANS_MOTS = "Aucun mot-clé actif : la collecte est annulée pour ne pas écarter tous les avis.";
const MESSAGE_TROP_D_AVIS = "Trop d'avis à rattraper : seuls les 300 derniers ont été lus.";
const formatParution = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

/** État partagé d'une collecte en cours. */
type Contexte = {
  d: Dependances;
  mots: string[];
  lireFiche: () => Promise<FicheContexte>;
  sansCle: boolean; // l'IA n'est pas disponible (pas d'appel, ou clé signalée absente)
  nonReclassees: number; // offres modifiées par un rectificatif que l'IA n'a pas pu reclasser
  /** Vrai une fois l'échéance de la collecte passée : plus d'appel à l'IA. Vérifié entre deux lots et deux rectificatifs. */
  horsDelai: () => boolean;
  dureeAtteinte: boolean;
};

function numeroSeul(idweb: string, motif: "mots_cles" | "rectificatif_orphelin"): Ecart {
  return { idweb, motif, client: null, raison: null, regleId: null, confiance: null, decidePar: null };
}

function dateDepassee(o: Offre): Ecart {
  return {
    idweb: o.idweb,
    motif: "date_depassee",
    client: o.client,
    raison: "Date limite dépassée",
    regleId: null,
    confiance: null,
    decidePar: null,
  };
}

/**
 * Date limite passée. Une offre modifiée par un rectificatif n'est jamais écartée pour sa date : le report
 * de date d'un rectificatif est souvent écrit en texte libre, sans date structurée ; elle attend une décision humaine.
 */
function estExpiree(o: Offre, maintenant: Date): boolean {
  return !o.modifiee && o.dateLimite !== null && Date.parse(o.dateLimite) < maintenant.getTime();
}

function nouvelleOffre(a: AvisBoamp, motsTrouves: string[]): Offre {
  return {
    idweb: a.idweb,
    objet: a.objet,
    client: a.client,
    dateParution: a.dateParution,
    dateLimite: a.dateLimite,
    urlAvis: a.urlAvis,
    avis: a.brut,
    texteAvis: a.texte,
    motsTrouves,
    statut: "en_attente_tri",
    classement: null,
    resume: null,
    infosCles: null,
    argumentaire: null,
    confiance: null,
    avisIaDefavorable: null,
    modifiee: false,
    reprise: false,
    decidePar: null,
    decideLe: null,
  };
}

/** L'avis, tel que l'IA le lit, reconstitué depuis l'offre conservée. */
function versAvis(o: Offre): AvisBoamp {
  return {
    idweb: o.idweb,
    objet: o.objet,
    client: o.client,
    dateParution: o.dateParution,
    dateLimite: o.dateLimite,
    urlAvis: o.urlAvis,
    nature: "",
    etat: null,
    idwebOrigine: null,
    idwebLies: [],
    descripteurs: [],
    brut: o.avis,
    texte: o.texteAvis,
  };
}

/** « Rectificatif du 27 novembre 2026 : … » ; sans date de parution, « Rectificatif : … ». */
function texteRectificatif(r: AvisBoamp): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(r.dateParution)
    ? ` du ${formatParution.format(new Date(`${r.dateParution}T12:00:00Z`))}`
    : "";
  return `Rectificatif${date} : ${r.texte}`;
}

/**
 * Contenu d'un rectificatif à reporter sur l'offre d'origine (numéro, statut et décision inchangés).
 * Un rectificatif ne porte souvent que quelques lignes de correction : l'offre garde l'avis complet et l'adresse
 * de l'avis d'origine, et son texte s'allonge du texte du rectificatif (plusieurs rectificatifs s'ajoutent à la
 * suite). La date limite n'est remplacée que si le rectificatif en porte une, structurée.
 */
function contenuRectifie(origine: Offre, r: AvisBoamp, mots: string[]): Partial<Offre> {
  const texteAvis = plafonnerTexte(`${origine.texteAvis}\n\n${texteRectificatif(r)}`);
  const trouves = trouverMots(texteAvis, mots);
  return {
    objet: r.objet || origine.objet,
    client: r.client ?? origine.client,
    dateParution: r.dateParution || origine.dateParution,
    dateLimite: r.dateLimite ?? origine.dateLimite,
    texteAvis,
    // L'offre a déjà passé le filtre : sans mot dans le texte, on garde les anciens.
    motsTrouves: trouves.length > 0 ? trouves : origine.motsTrouves,
  };
}

/** Du plus ancien au plus récent ; sans date de parution en dernier ; à date égale, l'origine avant son rectificatif. */
function chronologique(a: AvisBoamp, b: AvisBoamp): number {
  return (
    Number(a.dateParution === "") - Number(b.dateParution === "") ||
    a.dateParution.localeCompare(b.dateParution) ||
    Number(estRectificatif(a)) - Number(estRectificatif(b)) ||
    a.idweb.localeCompare(b.idweb, "fr", { numeric: true })
  );
}

function messageSansCle(n: number): string {
  return n === 1
    ? "Clé d'API Claude absente : 1 offre attend le tri par l'IA."
    : `Clé d'API Claude absente : ${n} offres attendent le tri par l'IA.`;
}

function messageDureeMax(n: number): string {
  if (n === 0) return "Durée maximale atteinte.";
  return n === 1
    ? "Durée maximale atteinte : 1 offre attend la prochaine collecte."
    : `Durée maximale atteinte : ${n} offres attendent la prochaine collecte.`;
}

function messageNonReclassees(n: number): string {
  return n === 1
    ? "1 offre modifiée n'a pas pu être reclassée par l'IA."
    : `${n} offres modifiées n'ont pas pu être reclassées par l'IA.`;
}

export async function lancerCollecte(
  d: Dependances,
  o: { declencheur: "auto" | "manuel"; lancePar: string | null; mode: "derniers_300" | "depuis_derniere" },
): Promise<ResultatCollecte> {
  const { depot } = d;
  const bilan: BilanCollecte = {
    nbRecus: 0,
    nbNouveaux: 0,
    nbEcartesMots: 0,
    nbEcartesIa: 0,
    nbRetenus: 0,
    nbEnAttente: 0,
    nbRectificatifs: 0,
    ...versBilan(CONSOMMATION_NON_MESUREE),
  };
  /** Le bilan, consommation de l'IA relevée : à passer à chaque `majProgression` et `fermerCollecte`. */
  const mesure = (): ConsommationIa => d.consommationIa?.() ?? (d.appelIa === null ? CONSOMMATION_NULLE : CONSOMMATION_NON_MESUREE);
  const releve = (): BilanCollecte => Object.assign(bilan, versBilan(mesure()));
  let idCollecte: number | null = null;
  let finSuivi: (() => void) | undefined;
  const echeance = d.maintenant().getTime() + (d.dureeMaxMs ?? DUREE_MAX_MS);

  try {
    // 1. Verrou (périmé après 30 minutes sans activité).
    await depot.libererVerrousPerimes(new Date(d.maintenant().getTime() - VERROU_PERIME_MS));
    idCollecte = await depot.ouvrirCollecte({ declencheur: o.declencheur, lancePar: o.lancePar });
    if (idCollecte === null) {
      return { ok: false, motif: "deja_en_cours", message: "Une collecte est déjà en cours." };
    }
    const id = idCollecte;
    finSuivi = d.suivi?.(id, () => depot.fermerCollecte(id, releve(), MESSAGE_INTERROMPUE));

    // Sans mot-clé actif, tout serait écarté pour toujours : on refuse avant toute écriture.
    const mots = await depot.motsClesActifs();
    if (mots.length === 0) {
      await depot.fermerCollecte(id, releve(), MESSAGE_SANS_MOTS);
      return { ok: false, motif: "sans_mots_cles", message: MESSAGE_SANS_MOTS };
    }

    // 2. Avis du BOAMP.
    let recus: AvisBoamp[];
    let tropDAvis = false;
    try {
      const depuis = o.mode === "depuis_derniere" ? await depot.dateDerniereCollecteReussie() : null;
      if (!depuis) {
        recus = await d.boamp.recupererDerniersAvis(NB_DERNIERS);
      } else {
        try {
          recus = await d.boamp.recupererAvisDepuis(depuis);
        } catch (e) {
          // Rattrapage hors de portée de l'API : on se rabat sur les 300 derniers, et on le dit.
          if (!(e instanceof ErreurTropDAvis)) throw e;
          console.error(`Collecte n° ${id} : ${e.message} Repli sur les ${NB_DERNIERS} derniers avis.`);
          tropDAvis = true;
          recus = await d.boamp.recupererDerniersAvis(NB_DERNIERS);
        }
      }
    } catch (e) {
      if (!(e instanceof ErreurBoamp)) throw e;
      // Le message est une phrase fixe ; la cause technique reste dans les journaux du serveur.
      console.error(`Collecte n° ${id} : échec du BOAMP (${e.detail ?? "sans détail"}).`);
      await depot.fermerCollecte(id, releve(), e.message);
      return { ok: false, motif: "boamp", message: e.message };
    }
    bilan.nbRecus = recus.length;

    // 3. Avis de marché et rectificatifs, sans doublon, du plus ancien au plus récent.
    const parIdweb = new Map<string, AvisBoamp>();
    for (const a of recus) if (estAvisATraiter(a) && !parIdweb.has(a.idweb)) parIdweb.set(a.idweb, a);
    const connus = await depot.idwebConnus([...parIdweb.keys()]);
    const nouveaux = [...parIdweb.values()].filter((a) => !connus.has(a.idweb)).sort(chronologique);
    bilan.nbNouveaux = nouveaux.length;

    // La fiche n'est lue qu'une fois, et seulement si l'IA doit servir.
    let fiche: Promise<FicheContexte> | null = null;
    const ctx: Contexte = {
      d,
      mots,
      lireFiche: () => (fiche ??= depot.lireFiche()),
      sansCle: d.appelIa === null,
      nonReclassees: 0,
      horsDelai: () => d.maintenant().getTime() >= echeance,
      dureeAtteinte: false,
    };

    // 4. Rectificatifs et filtre par mots-clés.
    for (const a of nouveaux) {
      if (estRectificatif(a)) {
        bilan.nbRectificatifs++;
        await traiterRectificatif(ctx, a);
        await depot.ecarter(numeroSeul(a.idweb, "rectificatif_orphelin"));
        continue;
      }
      const trouves = trouverMots(a.texte, mots);
      if (trouves.length === 0) {
        await depot.ecarter(numeroSeul(a.idweb, "mots_cles"));
        bilan.nbEcartesMots++;
      } else {
        await depot.enregistrerOffre(nouvelleOffre(a, trouves));
      }
    }

    // 5. Dates limites passées : offres en attente (sans appel à l'IA), puis offres à décider.
    for (const attente of await depot.offresEnAttenteDeTri()) {
      if (estExpiree(attente, d.maintenant())) await depot.ecarterSiStatut(dateDepassee(attente), "en_attente_tri");
    }
    await ecarterADeciderExpirees(d);

    // 6. Tri par l'IA, par lots ; chaque lot est attendu en entier avant de poursuivre.
    const aTrier = await depot.offresEnAttenteDeTri();
    bilan.nbEnAttente = aTrier.length;
    await depot.majProgression(id, releve());
    const taille = Math.max(1, Math.floor(d.parallelisme ?? PARALLELISME_PAR_DEFAUT));
    for (let i = 0; i < aTrier.length && !ctx.sansCle && d.appelIa; i += taille) {
      if (ctx.horsDelai()) {
        ctx.dureeAtteinte = true;
        break;
      }
      const appel = d.appelIa;
      const ficheLue = await ctx.lireFiche();
      const issues = await Promise.allSettled(
        aTrier.slice(i, i + taille).map((offre) => trierUne(d, offre, ficheLue, appel, bilan)),
      );
      const echec = issues.find((x): x is PromiseRejectedResult => x.status === "rejected");
      if (echec) throw echec.reason;
      if (issues.some((x) => x.status === "fulfilled" && x.value === "sans_cle")) ctx.sansCle = true;
      bilan.nbEnAttente = (await depot.offresEnAttenteDeTri()).length;
      await depot.majProgression(id, releve());
    }

    // 7. Expiration rejouée après le tri, puis clôture.
    await ecarterADeciderExpirees(d);
    bilan.nbEnAttente = (await depot.offresEnAttenteDeTri()).length;
    const messages: string[] = [];
    if (tropDAvis) messages.push(MESSAGE_TROP_D_AVIS);
    if (ctx.sansCle && bilan.nbEnAttente > 0) messages.push(messageSansCle(bilan.nbEnAttente));
    if (ctx.dureeAtteinte) messages.push(messageDureeMax(bilan.nbEnAttente));
    if (ctx.nonReclassees > 0) messages.push(messageNonReclassees(ctx.nonReclassees));
    const avertissement = messages.length > 0 ? messages.join(" ") : null;
    await depot.fermerCollecte(id, releve(), undefined, avertissement ?? undefined);
    return { ok: true, idCollecte: id, bilan, avertissement };
  } catch (e) {
    // Jamais de message technique (codes PostgREST, SDK…) à l'écran : le détail part dans les journaux.
    console.error(`Collecte${idCollecte !== null ? ` n° ${idCollecte}` : ""} : erreur interne.`, e);
    const message = MESSAGE_INTERNE;
    if (idCollecte !== null) {
      try {
        await depot.fermerCollecte(idCollecte, releve(), message);
      } catch {
        // Le verrou sera libéré après 30 minutes sans activité.
      }
    }
    return { ok: false, motif: "interne", message };
  } finally {
    finSuivi?.();
  }
}

/** Consommation de l'IA, en champs du bilan. */
function versBilan(
  c: ConsommationIa,
): Pick<BilanCollecte, "iaAppels" | "iaJetonsEntree" | "iaJetonsSortie" | "iaJetonsCacheLus" | "iaJetonsCacheEcrits" | "coutUsd" | "coutPartiel"> {
  return {
    iaAppels: c.appels,
    iaJetonsEntree: c.jetonsEntree,
    iaJetonsSortie: c.jetonsSortie,
    iaJetonsCacheLus: c.jetonsCacheLus,
    iaJetonsCacheEcrits: c.jetonsCacheEcrits,
    coutUsd: c.coutUsd,
    coutPartiel: c.coutPartiel,
  };
}

/** Écarte les offres « à décider » expirées, sauf les modifiées et celles qui ont changé de statut entre-temps. */
async function ecarterADeciderExpirees(d: Dependances): Promise<void> {
  for (const expiree of await d.depot.offresADeciderExpirees(d.maintenant())) {
    if (expiree.modifiee) continue; // attend une décision humaine (voir `estExpiree`)
    await d.depot.ecarterSiStatut(dateDepassee(expiree), "a_decider");
  }
}

/** Trie une offre en attente ; une ErreurIa la laisse en attente. Toute autre erreur est propagée. */
async function trierUne(
  d: Dependances,
  offre: Offre,
  fiche: FicheContexte,
  appel: AppelIa,
  bilan: BilanCollecte,
): Promise<"trie" | "echec" | "sans_cle"> {
  let r;
  try {
    r = await trierOffre(versAvis(offre), fiche, appel, { maintenant: d.maintenant() });
  } catch (e) {
    if (e instanceof ErreurIa) return e.motif === "sans_cle" ? "sans_cle" : "echec";
    throw e;
  }
  if (r.classement === "ne_peut_pas") {
    const ecartee = await d.depot.ecarterSiStatut(
      {
        idweb: offre.idweb,
        motif: "ia",
        client: offre.client,
        raison: r.raisonRefus,
        regleId: r.regleId,
        confiance: r.confiance,
        decidePar: null,
      },
      "en_attente_tri",
    );
    if (ecartee) bilan.nbEcartesIa++;
  } else {
    await d.depot.enregistrerOffre({
      ...offre,
      statut: "a_decider",
      classement: r.classement,
      resume: r.resume,
      infosCles: r.infosCles,
      argumentaire: r.argumentaire,
      confiance: r.confiance,
    });
    bilan.nbRetenus++;
  }
  return "trie";
}

/**
 * Reclasse une offre déjà montrée à un humain, sans possibilité de l'écarter.
 * Renvoie les champs du classement, ou null si l'IA n'a pas pu le faire.
 */
async function reclasser(ctx: Contexte, offre: Offre): Promise<Partial<Offre> | null> {
  const appel = ctx.d.appelIa;
  if (ctx.sansCle || !appel) return null;
  if (ctx.horsDelai()) {
    ctx.dureeAtteinte = true;
    return null;
  }
  try {
    const t = await trierOffre(versAvis(offre), await ctx.lireFiche(), appel, {
      interdireRefus: true,
      maintenant: ctx.d.maintenant(),
    });
    if (t.classement === "ne_peut_pas") {
      throw new ErreurIa("Tri sans refus : l'IA a quand même renvoyé « ne_peut_pas ».", "sortie_invalide");
    }
    return {
      classement: t.classement,
      resume: t.resume,
      infosCles: t.infosCles,
      argumentaire: t.argumentaire,
      confiance: t.confiance,
      avisIaDefavorable: t.refusEvite ?? null,
    };
  } catch (e) {
    if (!(e instanceof ErreurIa)) throw e;
    if (e.motif === "sans_cle") ctx.sansCle = true;
    return null;
  }
}

/**
 * Règles de la spec 4.5 pour l'offre d'origine ; l'écart du rectificatif lui-même est posé par l'appelant.
 * Les écritures sont conditionnées au statut lu : si une décision humaine est intervenue pendant l'appel
 * à l'IA, l'état courant est relu et la règle réappliquée (GO conservé ; offre écartée : rien de plus).
 */
async function traiterRectificatif(ctx: Contexte, r: AvisBoamp): Promise<void> {
  const { depot } = ctx.d;
  let classement: Partial<Offre> | null | undefined; // undefined : IA pas encore sollicitée
  let idOrigine = r.idwebOrigine ?? "";

  for (let essai = 0; essai < ESSAIS_RECTIFICATIF; essai++) {
    // L'avis d'origine est la première offre existante parmi les avis liés (un rectificatif de
    // rectificatif cite souvent d'abord le rectificatif précédent, qui n'est pas une offre).
    let courante: Offre | null = null;
    for (const id of r.idwebLies) {
      courante = await depot.lireOffre(id);
      if (courante) break;
    }
    if (!courante) return; // origine écartée ou inconnue : numéro seul
    idOrigine = courante.idweb;
    const contenu = contenuRectifie(courante, r, ctx.mots);

    if (courante.statut === "en_attente_tri") {
      // Jamais montrée à un humain : contenu mis à jour, triée normalement ensuite (refus possible). Marquée
      // « modifiée » : protégée des expirations (report de date souvent en texte libre), signalée à l'expert (spec 4.5).
      if (await depot.majContenuSiStatut(idOrigine, "en_attente_tri", { ...contenu, modifiee: true })) return;
      continue;
    }

    // Déjà montrée à un humain : mise à jour, jamais écartée, décision conservée.
    if (classement === undefined) classement = await reclasser(ctx, { ...courante, ...contenu });
    const maj: Partial<Offre> = { ...contenu, modifiee: true, ...(classement ?? {}) };
    if (await depot.majContenuSiStatut(idOrigine, courante.statut, maj)) {
      if (classement === null) ctx.nonReclassees++;
      return;
    }
  }
  throw new Error(`Le rectificatif ${r.idweb} n'a pas pu être appliqué : l'offre ${idOrigine} change sans cesse de statut.`);
}
