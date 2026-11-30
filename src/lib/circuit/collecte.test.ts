import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { normaliserAvis, type AvisBoamp } from "@/lib/boamp/avis";
import { ErreurBoamp, ErreurTropDAvis } from "@/lib/boamp/client";
import { ErreurIa, type AppelIa } from "@/lib/ia/client";
import { creerCompteurIa } from "@/lib/ia/consommation";
import type { ResultatTri } from "@/lib/ia/schemas";
import { lancerCollecte, type Dependances } from "./collecte";
import { creerDepotMemoire, type CollecteMemoire, type EtatMemoire, type RegleMemoire } from "./depot-memoire";
import type { Ecart, Offre } from "./types";

const MAINTENANT = new Date("2026-11-27T08:00:00Z");
const MESSAGE_INTERNE = "Erreur interne pendant la collecte. Le détail est dans les journaux du serveur.";
const MOTS = ["formation", "handicap", "diversité"];
const REGLE_TRAVAUX: RegleMemoire = {
  id: 3,
  texte: "Écarter les marchés de travaux.",
  active: true,
  contestee: false,
  origineIdweb: "26-000999",
  origineClient: null,
  originePhrase: "On ne fait pas de travaux.",
  creePar: null,
  creeLe: "2026-11-20T10:00:00Z",
};

/** Avis tel que le BOAMP le renvoie, normalisé comme en production. */
function avis(
  idweb: string,
  o: {
    objet?: string;
    nature?: string;
    donnees?: string;
    annonceLie?: string[];
    parution?: string;
    limite?: string | null;
    acheteur?: string;
  } = {},
): AvisBoamp {
  const a = normaliserAvis({
    idweb,
    objet: o.objet ?? "Formation des agents à l'accueil du public en situation de handicap",
    nature: o.nature ?? "APPEL_OFFRE",
    etat: o.nature === "RECTIFICATIF" ? "RECTIFICATIF" : "INITIAL",
    annonce_lie: o.annonceLie,
    nomacheteur: o.acheteur ?? `Acheteur ${idweb}`,
    dateparution: o.parution ?? "2026-11-26",
    datelimitereponse: o.limite === undefined ? "2027-01-15T12:00:00+01:00" : o.limite,
    donnees: o.donnees ?? JSON.stringify({ lieu: "Rennes" }),
  });
  if (!a) throw new Error("avis de test invalide");
  return a;
}

/** Offre déjà en base, construite à la main. */
function offre(idweb: string, o: Partial<Offre> = {}): Offre {
  return {
    idweb,
    objet: "Formation des managers à la diversité",
    client: `Acheteur ${idweb}`,
    dateParution: "2026-11-20",
    dateLimite: "2027-01-15T11:00:00.000Z",
    urlAvis: `https://www.boamp.fr/pages/avis/?q=idweb:${idweb}`,
    avis: { idweb },
    texteAvis: "Formation des managers à la diversité",
    motsTrouves: ["formation", "diversité"],
    statut: "a_decider",
    classement: "peut_faire",
    resume: "Ancien résumé.",
    infosCles: { lieu: "Lyon", modalite: "sur_place", dureeMarche: null, montantEstime: null },
    argumentaire: null,
    confiance: 80,
    avisIaDefavorable: null,
    modifiee: false,
    reprise: false,
    decidePar: null,
    decideLe: null,
    ...o,
  };
}

const reponseFaire: ResultatTri = {
  classement: "peut_faire",
  confiance: 82,
  resume: "Un acheteur public cherche une formation.",
  infosCles: { lieu: "Rennes", modalite: "sur_place", dureeMarche: "12 mois", montantEstime: null },
  argumentaire: null,
  raisonRefus: null,
  regleId: null,
};

/**
 * IA simulée, qui lit l'avis transmis : « travaux » → ne_peut_pas (règle 3),
 * « PANNE » → ErreurIa api, sinon peut_faire.
 */
function iaSimulee() {
  const fn = vi.fn(async ({ utilisateur }: { utilisateur: string }) => {
    const texte = utilisateur.slice(utilisateur.indexOf("<avis>"));
    if (texte.includes("PANNE")) throw new ErreurIa("Appel à l'API Claude en échec (529).", "api");
    if (texte.includes("travaux")) {
      return { ...reponseFaire, classement: "ne_peut_pas", confiance: 85, raisonRefus: "Marché de travaux.", regleId: 3 };
    }
    return reponseFaire;
  });
  return fn as unknown as AppelIa & typeof fn;
}

function boampSimule(liste: AvisBoamp[] | Error) {
  const repondre = async () => {
    if (liste instanceof Error) throw liste;
    return liste;
  };
  return { recupererDerniersAvis: vi.fn(repondre), recupererAvisDepuis: vi.fn(repondre) };
}

/** Horloge partagée par le circuit et le dépôt ; `avancer` la fait progresser. */
function horloge() {
  let t = MAINTENANT.getTime();
  return { maintenant: () => new Date(t), avancer: (minutes: number) => void (t += minutes * 60_000) };
}

function monter(
  liste: AvisBoamp[] | Error,
  o: { initial?: Partial<EtatMemoire>; appelIa?: AppelIa | null; parallelisme?: number } = {},
) {
  const h = horloge();
  const depot = creerDepotMemoire(
    { motsCles: MOTS.map((mot) => ({ mot, actif: true })), regles: [REGLE_TRAVAUX], ...o.initial },
    h.maintenant,
  );
  const boamp = boampSimule(liste);
  const ia = iaSimulee();
  const d: Dependances = {
    depot,
    boamp,
    appelIa: o.appelIa === undefined ? ia : o.appelIa,
    maintenant: h.maintenant,
    parallelisme: o.parallelisme,
  };
  return { depot, boamp, ia, d, h };
}

/** Consommation de l'IA d'un bilan quand le circuit ne la mesure pas (dépendance `consommationIa` absente). */
const SANS_MESURE = { iaAppels: 0, iaJetonsEntree: 0, iaJetonsSortie: 0, iaJetonsCacheLus: 0, iaJetonsCacheEcrits: 0, coutUsd: null, coutPartiel: false };
const BILAN_VIDE = { nbRecus: 0, nbNouveaux: 0, nbEcartesMots: 0, nbEcartesIa: 0, nbRetenus: 0, nbEnAttente: 0, nbRectificatifs: 0, ...SANS_MESURE };

/** Collecte en cours commencée il y a `depuis` minutes, active pour la dernière fois il y a `inactive` minutes. */
function collecteEnCours(id: number, depuis: number, inactive: number): CollecteMemoire {
  const il_y_a = (m: number) => new Date(MAINTENANT.getTime() - m * 60_000).toISOString();
  return {
    id,
    declencheur: "auto",
    lancePar: null,
    debut: il_y_a(depuis),
    fin: null,
    derniereActivite: il_y_a(inactive),
    statut: "en_cours",
    bilan: BILAN_VIDE,
    erreur: null,
  };
}

const manuel = { declencheur: "manuel", lancePar: "u-1", mode: "derniers_300" } as const;

function numeroSeul(idweb: string, motif: Ecart["motif"]): Ecart {
  return { idweb, motif, client: null, raison: null, regleId: null, confiance: null, decidePar: null };
}

/** L'écart lu, sans l'horodatage posé par le dépôt. */
function sansDate(e: Ecart | null): Ecart | null {
  if (!e) return e;
  const reste: Ecart = { ...e };
  delete reste.ecarteLe;
  return reste;
}

describe("lancerCollecte", () => {
  it("écarte par mots-clés en ne gardant que le numéro", async () => {
    const { depot, ia, d } = monter([avis("26-000001", { objet: "Travaux de voirie", donnees: "{}" })]);
    const r = await lancerCollecte(d, manuel);
    expect(r.ok).toBe(true);
    expect(sansDate(await depot.lireEcart("26-000001"))).toEqual(numeroSeul("26-000001", "mots_cles"));
    expect(depot.etat.offres.size).toBe(0);
    expect(ia).not.toHaveBeenCalled();
  });

  it("envoie à l'IA les avis qui contiennent un mot-clé et range le résultat", async () => {
    const { depot, ia, d } = monter([
      avis("26-000001", { acheteur: "Ville de Rennes" }),
      avis("26-000002", { objet: "Formation et travaux de rénovation", acheteur: "Ville de Brest" }),
    ]);
    const r = await lancerCollecte(d, manuel);
    expect(r.ok).toBe(true);
    expect(ia).toHaveBeenCalledTimes(2);

    const retenue = await depot.lireOffre("26-000001");
    expect(retenue).toMatchObject({
      statut: "a_decider",
      classement: "peut_faire",
      resume: reponseFaire.resume,
      infosCles: reponseFaire.infosCles,
      confiance: 82,
      client: "Ville de Rennes",
      avisIaDefavorable: null,
      modifiee: false,
    });
    expect(retenue?.motsTrouves).toEqual(["formation", "handicap"]);

    expect(await depot.lireOffre("26-000002")).toBeNull();
    expect(sansDate(await depot.lireEcart("26-000002"))).toEqual({
      idweb: "26-000002",
      motif: "ia",
      client: "Ville de Brest",
      raison: "Marché de travaux.",
      regleId: 3,
      confiance: 85,
      decidePar: null,
    });
  });

  it("ne retraite jamais un avis déjà connu, quel que soit son statut", async () => {
    const liste = [
      avis("26-000001"),
      avis("26-000002", { objet: "Formation et travaux" }),
      avis("26-000003", { objet: "Voirie", donnees: "{}" }),
    ];
    const { depot, ia, d } = monter(liste);
    await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(2);
    const avant = structuredClone([...depot.etat.offres.values()]);

    const second = await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(2);
    expect(second).toMatchObject({ ok: true, bilan: { nbRecus: 3, nbNouveaux: 0, nbEcartesMots: 0, nbEcartesIa: 0 } });
    expect([...depot.etat.offres.values()]).toEqual(avant);
  });

  it("ignore attributions et annulations sans les enregistrer", async () => {
    const { depot, ia, d } = monter([
      avis("26-000001", { nature: "ATTRIBUTION" }),
      avis("26-000002", { nature: "ANNULATION" }),
    ]);
    const r = await lancerCollecte(d, manuel);
    expect(r).toMatchObject({ ok: true, bilan: { nbRecus: 2, nbNouveaux: 0 } });
    expect(depot.etat.offres.size).toBe(0);
    expect(depot.etat.ecarts.size).toBe(0);
    expect(ia).not.toHaveBeenCalled();
  });

  it("refuse une seconde collecte pendant la première", async () => {
    const { depot, d } = monter([]);
    let liberer!: () => void;
    const bloque = new Promise<AvisBoamp[]>((ok) => (liberer = () => ok([avis("26-000001")])));
    d.boamp.recupererDerniersAvis = vi.fn(() => bloque);

    const premiere = lancerCollecte(d, manuel);
    await vi.waitFor(() => expect(d.boamp.recupererDerniersAvis).toHaveBeenCalled());
    const seconde = await lancerCollecte(d, { ...manuel, declencheur: "auto", lancePar: null });
    expect(seconde).toEqual({ ok: false, motif: "deja_en_cours", message: "Une collecte est déjà en cours." });

    liberer();
    expect((await premiere).ok).toBe(true);
    expect(depot.etat.collectes).toHaveLength(1);
    expect(depot.etat.collectes[0].statut).toBe("terminee");
  });

  it("libère un verrou de plus de 30 minutes sans activité", async () => {
    const recent = monter([], { initial: { collectes: [collecteEnCours(1, 29, 29)] } });
    expect(await lancerCollecte(recent.d, manuel)).toMatchObject({ ok: false, motif: "deja_en_cours" });

    const perime = monter([], { initial: { collectes: [collecteEnCours(1, 31, 31)] } });
    const r = await lancerCollecte(perime.d, manuel);
    expect(r).toMatchObject({ ok: true, idCollecte: 2 });
    expect(perime.depot.etat.collectes[0].statut).toBe("echouee");
    expect(perime.depot.etat.collectes[0].erreur).toBeTruthy();
    expect(perime.depot.etat.collectes[1].statut).toBe("terminee");
  });

  it("ferme en échec lisible si le BOAMP tombe, sans rien écrire", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const { depot, d } = monter(new ErreurBoamp("L'API BOAMP a répondu par une erreur. Réessayez plus tard.", "HTTP 503"));
    const r = await lancerCollecte(d, manuel);
    expect(r).toEqual({ ok: false, motif: "boamp", message: "L'API BOAMP a répondu par une erreur. Réessayez plus tard." });
    expect(journal).toHaveBeenCalledWith(expect.stringContaining("HTTP 503"));
    journal.mockRestore();
    expect(depot.etat.offres.size).toBe(0);
    expect(depot.etat.ecarts.size).toBe(0);
    expect(depot.etat.collectes[0]).toMatchObject({
      statut: "echouee",
      erreur: "L'API BOAMP a répondu par une erreur. Réessayez plus tard.",
    });
    expect(depot.etat.collectes[0].fin).not.toBeNull();
  });

  it("laisse en attente l'offre dont le tri échoue et continue les autres", async () => {
    const { depot, ia, d } = monter([
      avis("26-000001", { parution: "2026-11-24" }),
      avis("26-000002", { objet: "Formation PANNE", parution: "2026-11-25" }),
      avis("26-000003", { parution: "2026-11-26" }),
    ]);
    const r = await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(3);
    expect(r).toMatchObject({ ok: true, avertissement: null, bilan: { nbEnAttente: 1, nbRetenus: 2, nbEcartesIa: 0 } });
    expect((await depot.lireOffre("26-000002"))?.statut).toBe("en_attente_tri");
    expect((await depot.lireOffre("26-000003"))?.statut).toBe("a_decider");
  });

  it("retente à la collecte suivante les offres restées en attente", async () => {
    const enAttente = offre("26-000010", {
      statut: "en_attente_tri",
      classement: null,
      resume: null,
      infosCles: null,
      confiance: null,
    });
    const { depot, ia, d } = monter([], { initial: { offres: new Map([[enAttente.idweb, enAttente]]) } });
    const r = await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ ok: true, bilan: { nbNouveaux: 0, nbRetenus: 1, nbEnAttente: 0 } });
    expect(await depot.lireOffre("26-000010")).toMatchObject({ statut: "a_decider", classement: "peut_faire", confiance: 82 });
  });

  it("s'arrête après les mots-clés sans clé d'API et le dit", async () => {
    const liste = [avis("26-000001"), avis("26-000002"), avis("26-000003", { objet: "Voirie", donnees: "{}" })];
    const sansCle = monter(liste, { appelIa: null });
    const r = await lancerCollecte(sansCle.d, manuel);
    expect(r).toMatchObject({ ok: true, bilan: { nbEcartesMots: 1, nbEnAttente: 2, nbRetenus: 0 } });
    expect(r.ok && r.avertissement).toBe("Clé d'API Claude absente : 2 offres attendent le tri par l'IA.");
    expect((await sansCle.depot.offresEnAttenteDeTri()).map((o) => o.idweb)).toEqual(["26-000001", "26-000002"]);
    expect(sansCle.depot.etat.collectes[0].statut).toBe("terminee");
    // La remarque est conservée avec la collecte, pour l'écran « Collecte » et son historique.
    expect(sansCle.depot.etat.collectes[0].avertissement).toBe("Clé d'API Claude absente : 2 offres attendent le tri par l'IA.");

    // Même arrêt si l'appel signale l'absence de clé : pas d'appel après le premier lot.
    const appel = vi.fn(async () => {
      throw new ErreurIa("Aucune clé d'API Claude n'est configurée.", "sans_cle");
    }) as unknown as AppelIa & ReturnType<typeof vi.fn>;
    const cleRefusee = monter(liste, { appelIa: appel, parallelisme: 1 });
    const r2 = await lancerCollecte(cleRefusee.d, manuel);
    expect(appel).toHaveBeenCalledTimes(1);
    expect(r2.ok && r2.avertissement).toContain("2 offres attendent");
  });

  it("traite un avis dont les donnees sont illisibles sur son objet", async () => {
    const illisible = avis("26-000001", { objet: "Formation au handicap", donnees: "{pas du json" });
    expect(illisible.texte).toBe("Formation au handicap");
    const { depot, ia, d } = monter([illisible]);
    await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(1);
    expect(await depot.lireOffre("26-000001")).toMatchObject({
      statut: "a_decider",
      texteAvis: "Formation au handicap",
      motsTrouves: ["formation", "handicap"],
    });
  });

  it("rectificatif d'une offre à décider : met à jour, marque modifiée, ne l'écarte jamais", async () => {
    const origine = offre("26-000010");
    const rectif = avis("26-000020", {
      nature: "RECTIFICATIF",
      annonceLie: ["26-000010"],
      objet: "Formation et travaux de mise en accessibilité",
      limite: "2027-02-01T12:00:00+01:00",
    });
    const { depot, ia, d } = monter([rectif], { initial: { offres: new Map([[origine.idweb, origine]]) } });
    const r = await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(1);

    const maj = await depot.lireOffre("26-000010");
    expect(maj).toMatchObject({
      idweb: "26-000010",
      statut: "a_decider",
      objet: "Formation et travaux de mise en accessibilité",
      dateLimite: "2027-02-01T12:00:00+01:00",
      modifiee: true,
      classement: "peut_apprendre",
      argumentaire: null,
      avisIaDefavorable: "Marché de travaux.",
    });
    expect(maj!.confiance).toBeLessThanOrEqual(40);
    // L'avis complet et l'adresse d'origine restent ; le texte du rectificatif s'ajoute à la suite.
    expect(maj!.avis).toEqual(origine.avis);
    expect(maj!.urlAvis).toBe(origine.urlAvis);
    expect(maj!.texteAvis).toBe(`${origine.texteAvis}\n\nRectificatif du 26 novembre 2026 : ${rectif.texte}`);
    expect(await depot.lireEcart("26-000010")).toBeNull();
    expect(sansDate(await depot.lireEcart("26-000020"))).toEqual(numeroSeul("26-000020", "rectificatif_orphelin"));
    expect(r).toMatchObject({ ok: true, bilan: { nbNouveaux: 1, nbEcartesIa: 0, nbEcartesMots: 0 } });
  });

  it("rectificatif d'une offre retenue : conserve le GO", async () => {
    const origine = offre("26-000010", {
      statut: "retenue",
      decidePar: "u-7",
      decideLe: "2026-11-25T09:00:00Z",
      avisIaDefavorable: "Ancien avis défavorable.",
    });
    const rectif = avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"], objet: "Formation au handicap, lot 2" });
    const { depot, ia, d } = monter([rectif], { initial: { offres: new Map([[origine.idweb, origine]]) } });
    await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(1);
    expect(await depot.lireOffre("26-000010")).toMatchObject({
      statut: "retenue",
      decidePar: "u-7",
      decideLe: "2026-11-25T09:00:00Z",
      objet: "Formation au handicap, lot 2",
      modifiee: true,
      classement: "peut_faire",
      resume: reponseFaire.resume,
      avisIaDefavorable: null,
      // L'avis complet et l'adresse d'origine restent.
      avis: origine.avis,
      urlAvis: origine.urlAvis,
    });
  });

  it("rectificatif d'une offre en attente : garde l'avis d'origine, ajoute la correction, marque modifiée", async () => {
    const origine = avis("26-000010", { objet: "Formation des managers", parution: "2026-11-25" });
    const rectif = avis("26-000020", {
      nature: "RECTIFICATIF",
      annonceLie: ["26-000010"],
      objet: "Formation des managers à la diversité, date reportée",
      parution: "2026-11-26",
      limite: "2027-03-01T12:00:00+01:00",
    });
    // Le BOAMP renvoie du plus récent au plus ancien : le rectificatif arrive en premier.
    const { depot, ia, d } = monter([rectif, origine], { appelIa: null });
    await lancerCollecte(d, manuel);
    expect(ia).not.toHaveBeenCalled();
    const remplacee = await depot.lireOffre("26-000010");
    expect(remplacee).toMatchObject({
      idweb: "26-000010",
      statut: "en_attente_tri",
      objet: "Formation des managers à la diversité, date reportée",
      dateLimite: "2027-03-01T12:00:00+01:00",
      texteAvis: `${origine.texte}\n\nRectificatif du 26 novembre 2026 : ${rectif.texte}`,
      avis: origine.brut,
      urlAvis: origine.urlAvis,
      motsTrouves: ["formation", "diversité"],
      // Marquée « modifiée » : protégée des expirations, et l'expert saura que l'avis a été rectifié (spec 4.5).
      modifiee: true,
    });
    expect(sansDate(await depot.lireEcart("26-000020"))).toEqual(numeroSeul("26-000020", "rectificatif_orphelin"));

    // Trié ensuite normalement, sur le nouveau contenu.
    d.appelIa = ia;
    await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(1);
    expect(ia.mock.calls[0][0].utilisateur).toContain("date reportée");
    expect(await depot.lireOffre("26-000010")).toMatchObject({ statut: "a_decider", modifiee: true });
  });

  it("rectificatif d'une offre écartée ou inconnue : numéro seul, aucun appel IA", async () => {
    const ecartee: Ecart = {
      idweb: "26-000010",
      motif: "ia",
      client: "Ville de Brest",
      raison: "Marché de travaux.",
      regleId: 3,
      confiance: 85,
      decidePar: null,
    };
    const { depot, ia, d } = monter(
      [
        avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"] }),
        avis("26-000021", { nature: "RECTIFICATIF", annonceLie: ["26-000999"] }),
        avis("26-000022", { nature: "RECTIFICATIF" }),
      ],
      { initial: { ecarts: new Map([[ecartee.idweb, { ...ecartee, ecarteLe: "2026-11-20T10:00:00Z" }]]) } },
    );
    const r = await lancerCollecte(d, manuel);
    expect(ia).not.toHaveBeenCalled();
    expect(depot.etat.offres.size).toBe(0);
    for (const id of ["26-000020", "26-000021", "26-000022"]) {
      expect(sansDate(await depot.lireEcart(id))).toEqual(numeroSeul(id, "rectificatif_orphelin"));
    }
    expect(sansDate(await depot.lireEcart("26-000010"))).toEqual(ecartee);
    expect(r).toMatchObject({ ok: true, bilan: { nbNouveaux: 3, nbEcartesMots: 0, nbEcartesIa: 0 } });
  });

  it("écarte les offres à décider dont la date limite est passée, pas les retenues, pas celles sans date", async () => {
    const passee = "2026-11-26T12:00:00+01:00";
    const offres = [
      offre("26-000001", { dateLimite: passee, client: "Ville de Rennes" }),
      offre("26-000002", { dateLimite: passee, statut: "retenue", decidePar: "u-7", decideLe: "2026-11-20T09:00:00Z" }),
      offre("26-000003", { dateLimite: null }),
      offre("26-000004", { dateLimite: "2026-12-15T12:00:00+01:00" }),
    ];
    const { depot, d } = monter([], { initial: { offres: new Map(offres.map((o) => [o.idweb, o])) } });
    await lancerCollecte(d, manuel);
    expect(sansDate(await depot.lireEcart("26-000001"))).toEqual({
      idweb: "26-000001",
      motif: "date_depassee",
      client: "Ville de Rennes",
      raison: "Date limite dépassée",
      regleId: null,
      confiance: null,
      decidePar: null,
    });
    expect(await depot.lireOffre("26-000001")).toBeNull();
    expect([...depot.etat.offres.keys()].sort()).toEqual(["26-000002", "26-000003", "26-000004"]);
  });

  it("compte juste", async () => {
    const dejaVu: Ecart = numeroSeul("26-000001", "mots_cles");
    const { depot, d } = monter(
      [
        avis("26-000001"), // déjà connu
        avis("26-000002", { nature: "ATTRIBUTION" }), // ignoré
        avis("26-000003", { objet: "Voirie", donnees: "{}" }), // mots-clés
        avis("26-000004", { objet: "Fourniture de carburant", donnees: "{}" }), // mots-clés
        avis("26-000005", { objet: "Formation et travaux" }), // IA : ne peut pas
        avis("26-000006"), // IA : peut faire
        avis("26-000007", { nature: "RECTIFICATIF", annonceLie: ["26-000999"] }), // rectificatif d'un avis inconnu
        avis("26-000008", { nature: "RECTIFICATIF", annonceLie: ["26-000006"] }), // rectificatif d'une offre de ce lot
      ],
      { initial: { ecarts: new Map([[dejaVu.idweb, { ...dejaVu, ecarteLe: "2026-11-20T10:00:00Z" }]]) } },
    );
    const r = await lancerCollecte(d, manuel);
    // Nouveaux = 2 écartés par mots-clés + 2 rectificatifs + 2 gardés pour l'IA (1 retenue, 1 écartée).
    const bilan = { nbRecus: 8, nbNouveaux: 6, nbEcartesMots: 2, nbEcartesIa: 1, nbRetenus: 1, nbEnAttente: 0, nbRectificatifs: 2, ...SANS_MESURE };
    expect(r).toEqual({ ok: true, idCollecte: 1, bilan, avertissement: null });
    expect(depot.etat.collectes[0]).toMatchObject({ statut: "terminee", bilan, erreur: null, lancePar: "u-1", declencheur: "manuel" });
  });

  it("depuis_derniere sans collecte passée prend les 300 derniers", async () => {
    const { boamp, d } = monter([]);
    await lancerCollecte(d, { ...manuel, mode: "depuis_derniere" });
    expect(boamp.recupererDerniersAvis).toHaveBeenCalledWith(300);
    expect(boamp.recupererAvisDepuis).not.toHaveBeenCalled();
  });

  it("depuis_derniere reprend au jour de la dernière collecte réussie", async () => {
    const collecte = (id: number, debut: string, statut: "terminee" | "echouee"): CollecteMemoire => ({
      id,
      declencheur: "auto",
      lancePar: null,
      debut,
      fin: debut,
      derniereActivite: debut,
      statut,
      bilan: BILAN_VIDE,
      erreur: statut === "echouee" ? "panne" : null,
    });
    const { boamp, d } = monter([], {
      initial: {
        collectes: [collecte(1, "2026-11-25T18:00:00Z", "terminee"), collecte(2, "2026-11-26T23:30:00Z", "terminee"), collecte(3, "2026-11-27T06:00:00Z", "echouee")],
      },
    });
    await lancerCollecte(d, { ...manuel, mode: "depuis_derniere" });
    // 23 h 30 UTC le 26 = 0 h 30 le 27 à Paris.
    expect(boamp.recupererAvisDepuis).toHaveBeenCalledWith("2026-11-27");
    expect(boamp.recupererDerniersAvis).not.toHaveBeenCalled();
  });

  it("lit la fiche une seule fois par collecte", async () => {
    const origine = offre("26-000010");
    const { depot, ia, d } = monter(
      [
        avis("26-000001"),
        avis("26-000002"),
        avis("26-000003"),
        avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"], parution: "2026-11-26" }),
      ],
      { initial: { offres: new Map([[origine.idweb, origine]]) }, parallelisme: 2 },
    );
    const lireFiche = vi.spyOn(depot, "lireFiche");
    const majProgression = vi.spyOn(depot, "majProgression");
    await lancerCollecte(d, manuel);
    expect(ia).toHaveBeenCalledTimes(4);
    expect(lireFiche).toHaveBeenCalledTimes(1);
    // Un appel avant le tri, puis un par lot : 3 offres par lots de 2, soit 2 lots.
    expect(majProgression).toHaveBeenCalledTimes(3);
  });

  it("ferme en échec toute erreur imprévue", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const { depot, d } = monter([avis("26-000001")]);
    const panne = new Error("connexion perdue");
    vi.spyOn(depot, "motsClesActifs").mockRejectedValue(panne);
    const r = await lancerCollecte(d, manuel);
    // Message fixe à l'écran et en base ; la cause technique part dans les journaux.
    expect(r).toEqual({ ok: false, motif: "interne", message: MESSAGE_INTERNE });
    expect(depot.etat.collectes[0].erreur).toBe(MESSAGE_INTERNE);
    expect(journal).toHaveBeenCalledWith(expect.stringContaining("erreur interne"), panne);
    journal.mockRestore();
    expect(depot.etat.collectes[0]).toMatchObject({ statut: "echouee" });
    expect(depot.etat.collectes[0].erreur).not.toContain("connexion perdue");
  });
});

describe("lancerCollecte : courses, expirations, verrou, avertissements", () => {
  const rectifDe = (idweb: string, origine: string, objet = "Formation au handicap, lot 2") =>
    avis(idweb, { nature: "RECTIFICATIF", annonceLie: [origine], objet });

  it("rectificatif : un GO pris pendant l'appel à l'IA est conservé", async () => {
    const origine = offre("26-000010");
    const m = monter([rectifDe("26-000020", "26-000010")], { initial: { offres: new Map([[origine.idweb, origine]]) } });
    const appel = vi.fn(async () => {
      await m.depot.deciderSiADecider("26-000010", { statut: "retenue", decidePar: "u-7", decideLe: "2026-11-27T08:00:30Z" });
      return reponseFaire;
    });
    m.d.appelIa = appel as unknown as AppelIa;
    const r = await lancerCollecte(m.d, manuel);
    expect(appel).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ ok: true, avertissement: null });
    expect(await m.depot.lireOffre("26-000010")).toMatchObject({
      statut: "retenue",
      decidePar: "u-7",
      decideLe: "2026-11-27T08:00:30Z",
      objet: "Formation au handicap, lot 2",
      modifiee: true,
      resume: reponseFaire.resume,
    });
  });

  it("rectificatif : un NO-GO pris pendant l'appel à l'IA ne fait pas réapparaître l'offre", async () => {
    const origine = offre("26-000010");
    const m = monter([rectifDe("26-000020", "26-000010")], { initial: { offres: new Map([[origine.idweb, origine]]) } });
    const noGo: Ecart = { idweb: "26-000010", motif: "no_go", client: origine.client, raison: "Hors champ.", regleId: null, confiance: null, decidePar: "u-7" };
    m.d.appelIa = (async () => {
      await m.depot.ecarter(noGo);
      return reponseFaire;
    }) as unknown as AppelIa;
    const r = await lancerCollecte(m.d, manuel);
    expect(r.ok).toBe(true);
    expect(await m.depot.lireOffre("26-000010")).toBeNull();
    expect(sansDate(await m.depot.lireEcart("26-000010"))).toEqual(noGo);
    expect(sansDate(await m.depot.lireEcart("26-000020"))).toEqual(numeroSeul("26-000020", "rectificatif_orphelin"));
  });

  it("n'écarte pas pour date dépassée une offre passée en retenue entre la lecture et l'écart", async () => {
    const expiree = offre("26-000001", { dateLimite: "2026-11-26T12:00:00Z" });
    const m = monter([], { initial: { offres: new Map([[expiree.idweb, expiree]]) } });
    const lire = m.depot.offresADeciderExpirees.bind(m.depot);
    vi.spyOn(m.depot, "offresADeciderExpirees").mockImplementation(async (t) => {
      const liste = await lire(t);
      await m.depot.deciderSiADecider("26-000001", { statut: "retenue", decidePar: "u-7", decideLe: "2026-11-27T08:00:00Z" });
      return liste;
    });
    await lancerCollecte(m.d, manuel);
    expect(await m.depot.lireOffre("26-000001")).toMatchObject({ statut: "retenue", decidePar: "u-7" });
    expect(await m.depot.lireEcart("26-000001")).toBeNull();
  });

  it("refuse la collecte sans mot-clé actif, avant toute écriture", async () => {
    const m = monter([avis("26-000001"), avis("26-000002", { objet: "Voirie", donnees: "{}" })], {
      initial: { motsCles: [{ mot: "formation", actif: false }] },
    });
    const message = "Aucun mot-clé actif : la collecte est annulée pour ne pas écarter tous les avis.";
    expect(await lancerCollecte(m.d, manuel)).toEqual({ ok: false, motif: "sans_mots_cles", message });
    expect(m.depot.etat.offres.size).toBe(0);
    expect(m.depot.etat.ecarts.size).toBe(0);
    expect(m.depot.etat.collectes[0]).toMatchObject({ statut: "echouee", erreur: message });
    expect(m.boamp.recupererDerniersAvis).not.toHaveBeenCalled();
  });

  it("n'envoie à l'IA aucune offre dont la date limite est passée", async () => {
    const ancienne = offre("26-000009", { statut: "en_attente_tri", classement: null, dateLimite: "2026-11-20T12:00:00Z", client: "Ville de Laval" });
    const m = monter(
      [avis("26-000001", { limite: "2026-11-27T07:00:00Z", acheteur: "Ville de Rennes" }), avis("26-000002")],
      { initial: { offres: new Map([[ancienne.idweb, ancienne]]) } },
    );
    const r = await lancerCollecte(m.d, manuel);
    expect(m.ia).toHaveBeenCalledTimes(1);
    expect(m.ia.mock.calls[0][0].utilisateur).not.toMatch(/26-000001|Ville de Rennes|Ville de Laval/);
    for (const [idweb, client] of [["26-000001", "Ville de Rennes"], ["26-000009", "Ville de Laval"]]) {
      expect(sansDate(await m.depot.lireEcart(idweb))).toEqual({ idweb, motif: "date_depassee", client, raison: "Date limite dépassée", regleId: null, confiance: null, decidePar: null });
    }
    expect(r).toMatchObject({ ok: true, bilan: { nbRetenus: 1, nbEnAttente: 0 } });
  });

  it("ne laisse aucune offre expirée « à décider » en fin de collecte", async () => {
    const m = monter([avis("26-000001", { limite: new Date(MAINTENANT.getTime() + 60 * 60_000).toISOString() })]);
    m.d.appelIa = (async () => {
      m.h.avancer(120); // le tri dure : la date limite passe pendant la collecte
      return reponseFaire;
    }) as unknown as AppelIa;
    await lancerCollecte(m.d, manuel);
    expect(await m.depot.lireOffre("26-000001")).toBeNull();
    expect((await m.depot.lireEcart("26-000001"))?.motif).toBe("date_depassee");
    expect([...m.depot.etat.offres.values()].filter((o) => o.statut === "a_decider")).toEqual([]);
  });

  it("rectificatif dont le reclassement échoue : contenu à jour, ancien classement, et le dit", async () => {
    const origine = offre("26-000010");
    const m = monter([rectifDe("26-000020", "26-000010", "Formation PANNE")], {
      initial: { offres: new Map([[origine.idweb, origine]]) },
    });
    const r = await lancerCollecte(m.d, manuel);
    expect(m.ia).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ ok: true, avertissement: "1 offre modifiée n'a pas pu être reclassée par l'IA." });
    expect(await m.depot.lireOffre("26-000010")).toMatchObject({
      statut: "a_decider",
      objet: "Formation PANNE",
      modifiee: true,
      classement: "peut_faire",
      resume: "Ancien résumé.",
      confiance: 80,
    });
  });

  it("rectificatifs sans clé : combine les deux avertissements", async () => {
    const a = offre("26-000010");
    const b = offre("26-000011", { statut: "retenue", decidePar: "u-7", decideLe: "2026-11-25T09:00:00Z" });
    const m = monter([avis("26-000001"), rectifDe("26-000020", "26-000010"), rectifDe("26-000021", "26-000011")], {
      appelIa: null,
      initial: { offres: new Map([[a.idweb, a], [b.idweb, b]]) },
    });
    const r = await lancerCollecte(m.d, manuel);
    expect(r.ok && r.avertissement).toBe(
      "Clé d'API Claude absente : 1 offre attend le tri par l'IA. 2 offres modifiées n'ont pas pu être reclassées par l'IA.",
    );
    expect(await m.depot.lireOffre("26-000011")).toMatchObject({ statut: "retenue", decidePar: "u-7", modifiee: true, objet: "Formation au handicap, lot 2" });
  });

  it("attend la fin du lot avant de fermer sur une erreur imprévue, sans écrire après", async () => {
    const m = monter([avis("26-000001"), avis("26-000002", { objet: "Formation lente" })], { parallelisme: 2 });
    m.d.appelIa = (async ({ utilisateur }: { utilisateur: string }) => {
      if (utilisateur.includes("lente")) await new Promise((ok) => setTimeout(ok, 20));
      return reponseFaire;
    }) as unknown as AppelIa;
    const journal: string[] = [];
    const enregistrer = m.depot.enregistrerOffre.bind(m.depot);
    vi.spyOn(m.depot, "enregistrerOffre").mockImplementation(async (o) => {
      if (o.statut === "a_decider" && o.idweb === "26-000001") throw new Error("disque plein");
      await enregistrer(o);
      journal.push(`ecrit ${o.idweb} ${o.statut}`);
    });
    const fermer = m.depot.fermerCollecte.bind(m.depot);
    vi.spyOn(m.depot, "fermerCollecte").mockImplementation(async (...a) => {
      journal.push("fermee");
      await fermer(...a);
    });
    const console_ = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await lancerCollecte(m.d, manuel);
    await new Promise((ok) => setTimeout(ok, 50));
    expect(r).toEqual({ ok: false, motif: "interne", message: MESSAGE_INTERNE });
    expect(console_).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: "disque plein" }));
    console_.mockRestore();
    expect(journal.at(-1)).toBe("fermee");
    expect(journal).toContain("ecrit 26-000002 a_decider");
  });

  it("garde le verrou d'une collecte longue mais active", async () => {
    const m = monter([], { initial: { collectes: [collecteEnCours(1, 120, 5)] } });
    expect(await lancerCollecte(m.d, manuel)).toMatchObject({ ok: false, motif: "deja_en_cours" });
    expect(m.depot.etat.collectes[0].statut).toBe("en_cours");
  });

  it("ne repasse pas en « terminee » une collecte libérée comme périmée", async () => {
    const m = monter([]);
    let liberer!: () => void;
    const bloque = new Promise<AvisBoamp[]>((ok) => (liberer = () => ok([])));
    m.d.boamp.recupererDerniersAvis = vi.fn().mockReturnValueOnce(bloque).mockResolvedValueOnce([]);

    const premiere = lancerCollecte(m.d, manuel);
    await vi.waitFor(() => expect(m.d.boamp.recupererDerniersAvis).toHaveBeenCalled());
    m.h.avancer(31);
    expect(await lancerCollecte(m.d, manuel)).toMatchObject({ ok: true, idCollecte: 2 });
    liberer();
    await premiere;
    expect(m.depot.etat.collectes.map((c) => c.statut)).toEqual(["echouee", "terminee"]);
  });

  it("traite l'avis d'origine avant son rectificatif paru le même jour, quel que soit le numéro", async () => {
    const origine = avis("26-000010", { objet: "Formation des managers", parution: "2026-11-26" });
    const rectif = avis("26-000005", { nature: "RECTIFICATIF", annonceLie: ["26-000010"], objet: "Formation des managers, report", parution: "2026-11-26" });
    const m = monter([origine, rectif], { appelIa: null });
    await lancerCollecte(m.d, manuel);
    expect((await m.depot.lireOffre("26-000010"))?.objet).toBe("Formation des managers, report");
  });

  it("rectificatif réel du BOAMP sur une offre à décider : garde l'avis, ajoute la correction, garde la date limite", async () => {
    const brut = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "boamp", "rectificatif.json"), "utf8"));
    const rectif = normaliserAvis(brut)!;
    expect(rectif.dateLimite).toBeNull(); // le report de date n'est que dans le texte libre
    const origine = offre("26-109370", {
      avis: { idweb: "26-109370", donnees: "avis complet d'origine" },
      texteAvis: "Formation des managers à la diversité\nAvis complet d'origine",
      dateLimite: "2026-12-10T11:00:00.000Z",
    });
    const m = monter([rectif], { initial: { offres: new Map([[origine.idweb, origine]]) } });
    const r = await lancerCollecte(m.d, manuel);
    expect(r).toMatchObject({ ok: true, bilan: { nbRectificatifs: 1 } });
    const maj = await m.depot.lireOffre("26-109370");
    expect(maj).toMatchObject({
      statut: "a_decider",
      modifiee: true,
      avis: origine.avis,
      urlAvis: origine.urlAvis,
      dateLimite: "2026-12-10T11:00:00.000Z",
    });
    expect(maj!.texteAvis.startsWith(`${origine.texteAvis}\n\nRectificatif du 27 novembre 2026 : `)).toBe(true);
    expect(maj!.texteAvis).toContain("La DLRO est repoussée au jeudi 17 décembre 2026, 12 h 00");
    // L'IA a relu l'avis d'origine et sa correction.
    expect(m.ia.mock.calls[0][0].utilisateur).toContain("Avis complet d'origine");
    expect(m.ia.mock.calls[0][0].utilisateur).toContain("La DLRO est repoussée");
    expect(sansDate(await m.depot.lireEcart("26-115301"))).toEqual(numeroSeul("26-115301", "rectificatif_orphelin"));
  });

  it("rectificatif avec une date limite structurée : la date de l'offre est mise à jour", async () => {
    const origine = offre("26-000010", { dateLimite: "2026-12-10T11:00:00.000Z" });
    const rectif = avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"], limite: "2027-01-20T12:00:00+01:00" });
    const m = monter([rectif], { initial: { offres: new Map([[origine.idweb, origine]]) } });
    await lancerCollecte(m.d, manuel);
    expect(await m.depot.lireOffre("26-000010")).toMatchObject({ dateLimite: "2027-01-20T12:00:00+01:00", modifiee: true });
  });

  it("rectificatif de rectificatif : l'origine est cherchée parmi tous les avis liés, et les corrections s'ajoutent", async () => {
    const origine = offre("26-000010", { texteAvis: "Formation des managers à la diversité" });
    const premier = avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"], objet: "Formation, premier report", parution: "2026-11-25", limite: null });
    const second = avis("26-000030", { nature: "RECTIFICATIF", annonceLie: ["26-000020", "26-000010"], objet: "Formation, second report", parution: "2026-11-26", limite: null });
    const m = monter([second, premier], { initial: { offres: new Map([[origine.idweb, origine]]) } });
    const r = await lancerCollecte(m.d, manuel);
    expect(r).toMatchObject({ ok: true, bilan: { nbRectificatifs: 2 } });
    const maj = await m.depot.lireOffre("26-000010");
    expect(maj).toMatchObject({ objet: "Formation, second report", modifiee: true, dateLimite: origine.dateLimite });
    expect(maj!.texteAvis).toBe(
      `${origine.texteAvis}\n\nRectificatif du 25 novembre 2026 : ${premier.texte}\n\nRectificatif du 26 novembre 2026 : ${second.texte}`,
    );
    for (const id of ["26-000020", "26-000030"]) {
      expect(sansDate(await m.depot.lireEcart(id))).toEqual(numeroSeul(id, "rectificatif_orphelin"));
    }
  });

  it("n'écarte jamais pour date dépassée une offre modifiée par un rectificatif, avant ou après le tri", async () => {
    const passee = "2026-11-26T12:00:00.000Z";
    const aDecider = offre("26-000001", { modifiee: true, dateLimite: passee });
    const enAttente = offre("26-000002", { modifiee: true, dateLimite: passee, statut: "en_attente_tri", classement: null, resume: null, confiance: null });
    const nonModifiee = offre("26-000003", { dateLimite: passee });
    const m = monter([], { initial: { offres: new Map([aDecider, enAttente, nonModifiee].map((o) => [o.idweb, o])) } });
    await lancerCollecte(m.d, manuel);
    expect(await m.depot.lireOffre("26-000001")).toMatchObject({ statut: "a_decider", modifiee: true });
    expect(await m.depot.lireOffre("26-000002")).toMatchObject({ statut: "a_decider", modifiee: true });
    expect(m.ia).toHaveBeenCalledTimes(1);
    expect(await m.depot.lireEcart("26-000001")).toBeNull();
    expect((await m.depot.lireEcart("26-000003"))?.motif).toBe("date_depassee");
  });

  it("une offre modifiée dont la date est passée n'est pas écartée à la collecte suivante", async () => {
    const origine = offre("26-000010", { dateLimite: new Date(MAINTENANT.getTime() + 60 * 60_000).toISOString() });
    const rectif = avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"], limite: null });
    const m = monter([rectif], { initial: { offres: new Map([[origine.idweb, origine]]) } });
    await lancerCollecte(m.d, manuel);
    m.h.avancer(24 * 60); // la date limite d'origine passe
    const r = await lancerCollecte(m.d, manuel);
    expect(r.ok).toBe(true);
    expect(await m.depot.lireOffre("26-000010")).toMatchObject({ statut: "a_decider", modifiee: true, dateLimite: origine.dateLimite });
    expect(await m.depot.lireEcart("26-000010")).toBeNull();
  });

  /** Avis d'origine dont la date limite est passée, et le rectificatif réel du BOAMP (report de date en texte libre). */
  function origineEtRectificatifReel() {
    const rectif = normaliserAvis(JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "boamp", "rectificatif.json"), "utf8")))!;
    expect(rectif.dateLimite).toBeNull();
    const origine = avis("26-109370", { parution: "2026-11-20", limite: "2026-11-26T12:00:00+01:00" });
    return { origine, rectif };
  }

  it("offre en attente rectifiée dans la même collecte, date d'origine passée : triée, à décider, modifiée", async () => {
    const { origine, rectif } = origineEtRectificatifReel();
    const m = monter([rectif, origine]);
    const appel = vi.fn(async () => reponseFaire);
    m.d.appelIa = appel as unknown as AppelIa;
    const r = await lancerCollecte(m.d, manuel);
    expect(r).toMatchObject({ ok: true, bilan: { nbRectificatifs: 1, nbRetenus: 1, nbEnAttente: 0 } });
    expect(appel).toHaveBeenCalledTimes(1);
    expect(await m.depot.lireEcart("26-109370")).toBeNull();
    const triee = await m.depot.lireOffre("26-109370");
    expect(triee).toMatchObject({
      statut: "a_decider",
      modifiee: true,
      classement: "peut_faire",
      avis: origine.brut,
      urlAvis: origine.urlAvis,
      dateLimite: origine.dateLimite,
    });
    expect(triee!.texteAvis).toContain("La DLRO est repoussée au jeudi 17 décembre 2026, 12 h 00");
  });

  it("offre en attente rectifiée, sans clé d'API : reste en attente, modifiée, et survit à la collecte suivante", async () => {
    const { origine, rectif } = origineEtRectificatifReel();
    const m = monter([rectif, origine], { appelIa: null });
    await lancerCollecte(m.d, manuel);
    expect(await m.depot.lireOffre("26-109370")).toMatchObject({ statut: "en_attente_tri", modifiee: true });
    m.h.avancer(24 * 60);
    const r = await lancerCollecte(m.d, manuel);
    expect(r).toMatchObject({ ok: true, bilan: { nbEnAttente: 1 } });
    expect(await m.depot.lireOffre("26-109370")).toMatchObject({ statut: "en_attente_tri", modifiee: true });
    expect(await m.depot.lireEcart("26-109370")).toBeNull();
    expect(m.ia).not.toHaveBeenCalled();
  });

  it("offre en attente non rectifiée dont la date est passée : écartée avant le tri", async () => {
    const m = monter([avis("26-000001", { limite: "2026-11-26T12:00:00+01:00", acheteur: "Ville de Rennes" })]);
    await lancerCollecte(m.d, manuel);
    expect(m.ia).not.toHaveBeenCalled();
    expect(await m.depot.lireOffre("26-000001")).toBeNull();
    expect(sansDate(await m.depot.lireEcart("26-000001"))).toEqual({
      idweb: "26-000001",
      motif: "date_depassee",
      client: "Ville de Rennes",
      raison: "Date limite dépassée",
      regleId: null,
      confiance: null,
      decidePar: null,
    });
  });

  it("rattrapage trop long : se rabat sur les 300 derniers avis et le dit", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const m = monter([avis("26-000001")]);
    m.depot.etat.collectes.push({ ...collecteEnCours(1, 10 * 24 * 60, 10 * 24 * 60), statut: "terminee", fin: MAINTENANT.toISOString() });
    m.boamp.recupererAvisDepuis.mockRejectedValue(new ErreurTropDAvis("12000 avis annoncés"));
    const r = await lancerCollecte(m.d, { declencheur: "auto", lancePar: null, mode: "depuis_derniere" });
    journal.mockRestore();
    expect(m.boamp.recupererAvisDepuis).toHaveBeenCalledWith("2026-11-17");
    expect(m.boamp.recupererDerniersAvis).toHaveBeenCalledWith(300);
    expect(r).toMatchObject({ ok: true, avertissement: "Trop d'avis à rattraper : seuls les 300 derniers ont été lus.", bilan: { nbRecus: 1, nbRetenus: 1 } });
    expect(m.depot.etat.collectes[1]).toMatchObject({ statut: "terminee", avertissement: "Trop d'avis à rattraper : seuls les 300 derniers ont été lus." });
  });

  it("une autre panne du BOAMP pendant le rattrapage reste un échec", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const m = monter(new ErreurBoamp("L'API BOAMP n'a pas répondu. Réessayez plus tard.", "délai"));
    m.depot.etat.collectes.push({ ...collecteEnCours(1, 60, 60), statut: "terminee", fin: MAINTENANT.toISOString() });
    const r = await lancerCollecte(m.d, { declencheur: "auto", lancePar: null, mode: "depuis_derniere" });
    journal.mockRestore();
    expect(r).toMatchObject({ ok: false, motif: "boamp" });
    expect(m.boamp.recupererDerniersAvis).not.toHaveBeenCalled();
  });

  it("traite en dernier les avis sans date de parution", async () => {
    const origine = avis("26-000010", { objet: "Formation des managers", parution: "2026-11-26" });
    const rectif = avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"], objet: "Formation des managers, report", parution: "" });
    expect(rectif.dateParution).toBe("");
    const m = monter([origine, rectif], { appelIa: null });
    await lancerCollecte(m.d, manuel);
    expect(await m.depot.lireOffre("26-000010")).toMatchObject({ objet: "Formation des managers, report", dateParution: "2026-11-26" });
  });
});

describe("lancerCollecte : consommation et coût de l'IA", () => {
  /** Jetons d'un appel réussi simulé, facturés au tarif de `claude-opus-5-5` (4 $ / 20 $ / 0,20 $ / 5 $ par million). */
  const USAGE = { input_tokens: 1_000, output_tokens: 500, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 0 };
  const COUT_APPEL = (1_000 * 4 + 500 * 20 + 10_000 * 0.2) / 1_000_000; // 0,016 $

  /** IA simulée (mêmes réponses que `iaSimulee`) branchée sur un vrai compteur, comme en production. */
  function monterMesure(liste: AvisBoamp[], o: { parallelisme?: number; modele?: (n: number) => string } = {}) {
    const m = monter(liste, { parallelisme: o.parallelisme });
    const compteur = creerCompteurIa();
    let n = 0;
    const appel = vi.fn(async (a: Parameters<AppelIa>[0]) => {
      const r = await m.ia(a); // lève pour « PANNE » : un appel en échec n'est pas compté
      compteur.surReponse({ modele: o.modele?.(n++) ?? "claude-opus-5-5", usage: USAGE });
      return r;
    });
    m.d.appelIa = appel as unknown as AppelIa;
    m.d.consommationIa = compteur.consommation;
    return { ...m, appel };
  }

  it("enregistre la consommation et le coût dans le bilan, à chaque progression et à la fermeture", async () => {
    const m = monterMesure(
      [avis("26-000001", { parution: "2026-11-24" }), avis("26-000002", { parution: "2026-11-25" }), avis("26-000003", { parution: "2026-11-26" })],
      { parallelisme: 2 },
    );
    const vus: { appels: number; cout: number | null }[] = [];
    const maj = m.depot.majProgression.bind(m.depot);
    vi.spyOn(m.depot, "majProgression").mockImplementation(async (id, bilan) => {
      vus.push({ appels: bilan.iaAppels, cout: bilan.coutUsd });
      await maj(id, bilan);
    });
    const r = await lancerCollecte(m.d, manuel);
    // Avant le tri : rien ; après le premier lot (2 offres) : 2 appels ; après le second : 3.
    expect(vus.map((v) => v.appels)).toEqual([0, 2, 3]);
    expect(vus[0].cout).toBe(0);
    expect(vus[1].cout).toBeCloseTo(2 * COUT_APPEL, 10);
    const attendu = { iaAppels: 3, iaJetonsEntree: 3_000, iaJetonsSortie: 1_500, iaJetonsCacheLus: 30_000, iaJetonsCacheEcrits: 0 };
    expect(r).toMatchObject({ ok: true, bilan: { nbRetenus: 3, ...attendu } });
    expect(r.ok && r.bilan.coutUsd).toBeCloseTo(3 * COUT_APPEL, 10);
    expect(m.depot.etat.collectes[0]).toMatchObject({ statut: "terminee", bilan: attendu });
    expect(m.depot.etat.collectes[0].bilan.coutUsd).toBeCloseTo(3 * COUT_APPEL, 10);
  });

  it("compte aussi le reclassement d'un rectificatif", async () => {
    const origine = offre("26-000010");
    const m = monterMesure([avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"] })]);
    m.depot.etat.offres.set(origine.idweb, origine);
    const r = await lancerCollecte(m.d, manuel);
    expect(m.appel).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ ok: true, bilan: { iaAppels: 1, nbRectificatifs: 1 } });
    expect(r.ok && r.bilan.coutUsd).toBeCloseTo(COUT_APPEL, 10);
  });

  it("ne compte que les appels réussis quand une partie échoue", async () => {
    const m = monterMesure([
      avis("26-000001", { parution: "2026-11-24" }),
      avis("26-000002", { objet: "Formation PANNE", parution: "2026-11-25" }),
      avis("26-000003", { parution: "2026-11-26" }),
    ]);
    const r = await lancerCollecte(m.d, manuel);
    expect(m.appel).toHaveBeenCalledTimes(3);
    expect(r).toMatchObject({ ok: true, bilan: { nbRetenus: 2, nbEnAttente: 1, iaAppels: 2, iaJetonsEntree: 2_000 } });
    expect(r.ok && r.bilan.coutUsd).toBeCloseTo(2 * COUT_APPEL, 10);
  });

  it("enregistre la consommation déjà faite quand la collecte échoue en cours de route", async () => {
    const m = monterMesure([avis("26-000001"), avis("26-000002")], { parallelisme: 1 });
    const enregistrer = m.depot.enregistrerOffre.bind(m.depot);
    vi.spyOn(m.depot, "enregistrerOffre").mockImplementation(async (o) => {
      if (o.statut === "a_decider" && o.idweb === "26-000002") throw new Error("disque plein");
      await enregistrer(o);
    });
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await lancerCollecte(m.d, manuel);
    journal.mockRestore();
    expect(r).toMatchObject({ ok: false, motif: "interne" });
    expect(m.depot.etat.collectes[0]).toMatchObject({ statut: "echouee", bilan: { iaAppels: 2 } });
    expect(m.depot.etat.collectes[0].bilan.coutUsd).toBeCloseTo(2 * COUT_APPEL, 10);
  });

  it("calcule au tarif du modèle de repli s'il est connu, et rend le coût partiel sinon, sans faire échouer la collecte", async () => {
    const liste = () => [avis("26-000001", { parution: "2026-11-24" }), avis("26-000002", { parution: "2026-11-25" })];
    const repliConnu = monterMesure(liste(), { modele: (n) => (n === 1 ? "claude-sonnet-5-5" : "claude-opus-5-5") });
    const r1 = await lancerCollecte(repliConnu.d, manuel);
    const sonnet = (1_000 * 2 + 500 * 10 + 10_000 * 0.1) / 1_000_000;
    expect(r1.ok && r1.bilan.coutUsd).toBeCloseTo(COUT_APPEL + sonnet, 10);

    const repliInconnu = monterMesure(liste(), { modele: (n) => (n === 1 ? "claude-inconnu-1" : "claude-opus-5-5") });
    const r2 = await lancerCollecte(repliInconnu.d, manuel);
    expect(r2).toMatchObject({ ok: true, bilan: { nbRetenus: 2, iaAppels: 2, iaJetonsEntree: 2_000, coutPartiel: true } });
    expect(r2.ok && r2.bilan.coutUsd).toBeCloseTo(COUT_APPEL, 10);
    expect(repliInconnu.depot.etat.collectes[0]).toMatchObject({ statut: "terminee", bilan: { iaAppels: 2, coutPartiel: true } });
  });

  it("sans IA ni mesure branchée : coût mesuré à 0, pas nul", async () => {
    const m = monter([avis("26-000001")], { appelIa: null });
    const r = await lancerCollecte(m.d, manuel);
    expect(r).toMatchObject({ ok: true, bilan: { ...SANS_MESURE, coutUsd: 0 } });
    expect(m.depot.etat.collectes[0].bilan).toMatchObject({ iaAppels: 0, coutUsd: 0 });
  });

  it("un compteur sans aucun appel donne un coût de 0", async () => {
    const m = monterMesure([avis("26-000001", { objet: "Voirie", donnees: "{}" })]);
    const r = await lancerCollecte(m.d, manuel);
    expect(m.appel).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: true, bilan: { iaAppels: 0, coutUsd: 0, coutPartiel: false } });
  });

  it("IA branchée sans mesure : zéro appel compté, coût inconnu", async () => {
    const m = monter([avis("26-000001")]);
    const r = await lancerCollecte(m.d, manuel);
    expect(m.ia).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ ok: true, bilan: { nbRetenus: 1, ...SANS_MESURE } });
    expect(m.depot.etat.collectes[0].bilan).toMatchObject(SANS_MESURE);
  });
});

describe("lancerCollecte : durée maximale", () => {
  /** IA simulée dont chaque appel dure `minutes` sur l'horloge injectée. */
  function iaLente(m: ReturnType<typeof monter>, minutes: number) {
    const appel = vi.fn(async (a: Parameters<AppelIa>[0]) => {
      m.h.avancer(minutes);
      return m.ia(a);
    });
    m.d.appelIa = appel as unknown as AppelIa;
    return appel;
  }

  it("passé 60 minutes, n'envoie plus rien à l'IA, ferme normalement et le dit", async () => {
    const m = monter(
      [avis("26-000001", { parution: "2026-11-24" }), avis("26-000002", { parution: "2026-11-25" }), avis("26-000003", { parution: "2026-11-26" })],
      { parallelisme: 1 },
    );
    const appel = iaLente(m, 40); // lot 1 : 40 min ; lot 2 : 80 min ; lot 3 : échéance dépassée
    const r = await lancerCollecte(m.d, manuel);
    expect(appel).toHaveBeenCalledTimes(2);
    expect(r).toMatchObject({ ok: true, bilan: { nbRetenus: 2, nbEnAttente: 1 }, avertissement: "Durée maximale atteinte : 1 offre attend la prochaine collecte." });
    expect(m.depot.etat.collectes[0]).toMatchObject({ statut: "terminee", avertissement: "Durée maximale atteinte : 1 offre attend la prochaine collecte." });
    expect((await m.depot.lireOffre("26-000003"))?.statut).toBe("en_attente_tri");
  });

  it("lit la durée maximale dans les dépendances, et accorde au pluriel", async () => {
    const m = monter([avis("26-000001", { parution: "2026-11-24" }), avis("26-000002", { parution: "2026-11-25" }), avis("26-000003", { parution: "2026-11-26" })], {
      parallelisme: 1,
    });
    m.d.dureeMaxMs = 10 * 60_000;
    const appel = iaLente(m, 11);
    const r = await lancerCollecte(m.d, manuel);
    expect(appel).toHaveBeenCalledTimes(1);
    expect(r.ok && r.avertissement).toBe("Durée maximale atteinte : 2 offres attendent la prochaine collecte.");
  });

  it("ne dit rien quand tout est trié avant l'échéance", async () => {
    const m = monter([avis("26-000001"), avis("26-000002")], { parallelisme: 1 });
    iaLente(m, 20);
    const r = await lancerCollecte(m.d, manuel);
    expect(r).toMatchObject({ ok: true, avertissement: null, bilan: { nbRetenus: 2, nbEnAttente: 0 } });
  });

  it("vérifie l'échéance entre deux rectificatifs : le suivant n'est plus reclassé", async () => {
    const a = offre("26-000010");
    const b = offre("26-000011");
    const m = monter(
      [
        avis("26-000020", { nature: "RECTIFICATIF", annonceLie: ["26-000010"], parution: "2026-11-25" }),
        avis("26-000021", { nature: "RECTIFICATIF", annonceLie: ["26-000011"], parution: "2026-11-26" }),
      ],
      { initial: { offres: new Map([[a.idweb, a], [b.idweb, b]]) } },
    );
    const appel = iaLente(m, 70);
    const r = await lancerCollecte(m.d, manuel);
    expect(appel).toHaveBeenCalledTimes(1);
    expect(await m.depot.lireOffre("26-000011")).toMatchObject({ modifiee: true, resume: "Ancien résumé." });
    expect(r.ok && r.avertissement).toBe("Durée maximale atteinte. 1 offre modifiée n'a pas pu être reclassée par l'IA.");
  });
});

describe("lancerCollecte : suivi des collectes en cours", () => {
  it("signale l'ouverture et la fin, et sait interrompre la collecte en échec avec son bilan", async () => {
    const m = monter([avis("26-000001")]);
    const evenements: string[] = [];
    let interrompre: (() => Promise<void>) | null = null;
    m.d.suivi = (id, f) => {
      evenements.push(`début ${id}`);
      interrompre = f;
      return () => void evenements.push(`fin ${id}`);
    };
    m.d.appelIa = (async (a: Parameters<AppelIa>[0]) => {
      evenements.push("appel");
      await interrompre!(); // un second signal d'arrêt pendant l'appel à l'IA
      return m.ia(a);
    }) as unknown as AppelIa;
    await lancerCollecte(m.d, manuel);
    expect(evenements).toEqual(["début 1", "appel", "fin 1"]);
    expect(m.depot.etat.collectes[0]).toMatchObject({ statut: "echouee", erreur: "Collecte interrompue par l'arrêt du serveur." });
  });

  it("signale la fin même quand la collecte échoue", async () => {
    const m = monter(new ErreurBoamp("BOAMP injoignable.", "HTTP 503"));
    const fins: number[] = [];
    m.d.suivi = (id) => () => void fins.push(id);
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    await lancerCollecte(m.d, manuel);
    journal.mockRestore();
    expect(fins).toEqual([1]);
  });
});

describe("creerDepotMemoire", () => {
  it("compose la fiche : socle, règles actives, 30 décisions les plus récentes d'abord", async () => {
    const offres = new Map<string, Offre>();
    for (let i = 0; i < 20; i++) {
      const id = `26-1${String(i).padStart(5, "0")}`;
      offres.set(id, offre(id, { statut: "retenue", objet: `Objet ${i}`, decidePar: "u-1", decideLe: `2026-11-${String(i + 1).padStart(2, "0")}T10:00:00Z` }));
    }
    offres.set("26-200000", offre("26-200000")); // à décider : pas une décision
    const ecarts = new Map<string, Ecart & { ecarteLe: string }>();
    for (let i = 0; i < 20; i++) {
      const id = `26-3${String(i).padStart(5, "0")}`;
      ecarts.set(id, { idweb: id, motif: "no_go", client: `Client ${i}`, raison: `Raison ${i}`, regleId: null, confiance: null, decidePar: "u-1", ecarteLe: `2026-11-${String(i + 1).padStart(2, "0")}T12:00:00Z` });
    }
    ecarts.set("26-400000", { idweb: "26-400000", motif: "date_depassee", client: "X", raison: "Date limite dépassée", regleId: null, confiance: null, decidePar: null, ecarteLe: "2026-11-30T12:00:00Z" });
    const depot = creerDepotMemoire({
      socle: "FrenchFlair fait de la formation.",
      offres,
      ecarts,
      regles: [REGLE_TRAVAUX, { ...REGLE_TRAVAUX, id: 4, texte: "Inactive.", active: false }],
    });
    const fiche = await depot.lireFiche();
    expect(fiche.socle).toBe("FrenchFlair fait de la formation.");
    expect(fiche.regles).toEqual([{ id: 3, texte: "Écarter les marchés de travaux.", origineIdweb: "26-000999" }]);
    expect(fiche.decisions).toHaveLength(30);
    expect(fiche.decisions[0]).toEqual({ sens: "no_go", idweb: "26-300019", client: "Client 19", raison: "Raison 19" });
    expect(fiche.decisions[1]).toEqual({ sens: "go", idweb: "26-100019", objet: "Objet 19", client: "Acheteur 26-100019", classement: "peut_faire" });
    expect(fiche.decisions.at(-1)).toEqual({ sens: "go", idweb: "26-100005", objet: "Objet 5", client: "Acheteur 26-100005", classement: "peut_faire" });
  });

  it("refuse un écart par mots-clés qui porterait plus que le numéro, comme la base", async () => {
    const depot = creerDepotMemoire();
    await expect(depot.ecarter({ ...numeroSeul("26-000001", "mots_cles"), client: "X" })).rejects.toThrow();
    expect(depot.etat.ecarts.size).toBe(0);
  });

  it("écarte en supprimant l'offre du même numéro", async () => {
    const depot = creerDepotMemoire({ offres: new Map([["26-000001", offre("26-000001")]]) });
    await depot.ecarter({ ...numeroSeul("26-000001", "no_go"), client: "X", raison: "Hors champ.", decidePar: "u-1" });
    expect(await depot.lireOffre("26-000001")).toBeNull();
    expect((await depot.idwebConnus(["26-000001", "26-000002"])).has("26-000001")).toBe(true);
  });

  it("offre les opérations de décision : décider, annuler un GO, règles", async () => {
    const depot = creerDepotMemoire({
      offres: new Map([
        ["26-000001", offre("26-000001")],
        ["26-000002", offre("26-000002", { statut: "retenue", decidePar: "u-1", decideLe: "2026-11-25T10:00:00Z" })],
      ]),
    });
    expect(await depot.deciderSiADecider("26-000001", { statut: "retenue", decidePar: "u-2", decideLe: "2026-11-27T10:00:00Z" })).toBe(true);
    expect(await depot.deciderSiADecider("26-000001", { statut: "retenue" })).toBe(false);
    expect(await depot.lireOffre("26-000001")).toMatchObject({ statut: "retenue", decidePar: "u-2" });

    expect(await depot.annulerGoSiRetenue("26-000002")).toBe(true);
    expect(await depot.lireOffre("26-000002")).toMatchObject({ statut: "a_decider", decidePar: null, decideLe: null });
    expect(await depot.annulerGoSiRetenue("26-000002")).toBe(false);

    const id1 = await depot.creerRegle({ texte: "R1", origineIdweb: "26-1", origineClient: null, originePhrase: "p", creePar: "u-1" });
    const id2 = await depot.creerRegle({ texte: "R2", origineIdweb: "26-2", origineClient: "C", originePhrase: "p", creePar: "u-1" });
    expect(id2).toBeGreaterThan(id1);
    expect(depot.etat.regles.find((r) => r.id === id1)).toMatchObject({ contestee: false, active: true });
  });
});
