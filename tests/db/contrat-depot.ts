/**
 * Contrat commun aux dépôts : la même suite passe sur le dépôt en mémoire (`npm test`)
 * et sur le dépôt Supabase (`npm run test:db`).
 *
 * Le dépôt mémoire tient son horloge de `new Date()` et le dépôt Supabase de `now()` : les dates
 * passées (activité d'une collecte, horodatage d'un écart) sont posées par un accès de test du banc,
 * jamais par l'horloge.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Depot } from "@/lib/circuit/depot";
import type { BilanCollecte, Ecart, Offre } from "@/lib/circuit/types";

/** Dépôt à tester, et accès de test à ce que l'interface `Depot` ne montre pas. */
export type BancDepot = {
  depot: Depot;
  /** Recule la dernière activité d'une collecte de `minutes` par rapport à maintenant. */
  reculerActivite(id: number, minutes: number): Promise<void>;
  /** Remplace l'horodatage d'un écart (ISO). */
  poserEcarteLe(idweb: string, horodatage: string): Promise<void>;
  lireCollecte(id: number): Promise<{ statut: string; erreur: string | null; bilan: BilanCollecte; fermee: boolean } | null>;
  /** Remarque de fin enregistrée par `fermerCollecte`. */
  lireAvertissement(id: number): Promise<string | null>;
  lireRegle(id: number): Promise<{ active: boolean; contestee: boolean } | null>;
  desactiverRegle(id: number): Promise<void>;
  /** Marque une règle contestée (ce que fait une reprise), sans la désactiver. */
  contesterRegle(id: number): Promise<void>;
  /** Remplace la date de début d'une collecte (ISO). */
  poserDebut(id: number, horodatage: string): Promise<void>;
  ajouterMotCle(mot: string, actif: boolean): Promise<void>;
  /** Contenu attendu de la fiche socle. */
  socle(): Promise<string>;
  /** Appelé une fois à la fin de la suite. */
  fermer?(): Promise<void>;
};

const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";
const MESSAGE_PERIME = "Collecte interrompue : verrou libéré après 30 minutes sans activité.";
const BILAN: BilanCollecte = {
  nbRecus: 12,
  nbNouveaux: 8,
  nbEcartesMots: 3,
  nbEcartesIa: 2,
  nbRetenus: 2,
  nbEnAttente: 1,
  nbRectificatifs: 2,
  iaAppels: 28,
  iaJetonsEntree: 92_000,
  iaJetonsSortie: 11_000,
  iaJetonsCacheLus: 3_000_000_000, // au-delà d'un entier sur 32 bits
  iaJetonsCacheEcrits: 6_000,
  coutUsd: 0.4321,
  coutPartiel: false,
};
/** Collecte ouverte, rien d'écrit : zéro appel, coût nul (non mesuré). */
const BILAN_VIDE: BilanCollecte = {
  nbRecus: 0,
  nbNouveaux: 0,
  nbEcartesMots: 0,
  nbEcartesIa: 0,
  nbRetenus: 0,
  nbEnAttente: 0,
  nbRectificatifs: 0,
  iaAppels: 0,
  iaJetonsEntree: 0,
  iaJetonsSortie: 0,
  iaJetonsCacheLus: 0,
  iaJetonsCacheEcrits: 0,
  coutUsd: null,
  coutPartiel: false,
};
const jourParis = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

export function offreTest(idweb: string, o: Partial<Offre> = {}): Offre {
  return {
    idweb,
    objet: `Formation des managers ${idweb}`,
    client: `Acheteur ${idweb}`,
    dateParution: "2026-11-20",
    dateLimite: "2027-01-15T11:00:00.000Z",
    urlAvis: `https://www.boamp.fr/pages/avis/?q=idweb:${idweb}`,
    avis: { idweb, objet: "Formation", donnees: { lieu: "Rennes", lots: [1, 2] } },
    texteAvis: "Formation des managers à la diversité.",
    motsTrouves: ["formation", "diversité"],
    statut: "a_decider",
    classement: "peut_faire",
    resume: "Résumé.",
    infosCles: { lieu: "Rennes", modalite: "sur_place", dureeMarche: "12 mois", montantEstime: null },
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

function ecartTest(idweb: string, o: Partial<Ecart> = {}): Ecart {
  return { idweb, motif: "ia", client: `Acheteur ${idweb}`, raison: "Hors sujet.", regleId: null, confiance: 90, decidePar: null, ...o };
}

const parIdweb = (offres: Offre[]) => offres.map((o) => o.idweb).sort();

export function contratDepot(nom: string, fabrique: () => Promise<BancDepot>): void {
  describe(`contrat du dépôt : ${nom}`, () => {
    let banc: BancDepot;
    let depot: Depot;

    beforeEach(async () => {
      banc = await fabrique();
      depot = banc.depot;
    });

    afterAll(async () => {
      await banc?.fermer?.();
    });

    async function regle(texte: string, origineIdweb = "26-999999"): Promise<number> {
      return depot.creerRegle({ texte, origineIdweb, origineClient: null, originePhrase: "Phrase.", creePar: U1 });
    }

    describe("collectes et verrou", () => {
      it("ouvrirCollecte renvoie null tant qu'une collecte est en cours, puis rouvre après fermeture", async () => {
        const id = await depot.ouvrirCollecte({ declencheur: "manuel", lancePar: U1 });
        expect(id).toEqual(expect.any(Number));
        expect(await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null })).toBeNull();
        await depot.fermerCollecte(id!, BILAN);
        expect(await banc.lireCollecte(id!)).toEqual({ statut: "terminee", erreur: null, bilan: BILAN, fermee: true });
        const autre = await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null });
        expect(autre).not.toBeNull();
        expect(autre).not.toBe(id);
      });

      it("fermerCollecte avec une erreur passe la collecte en « echouee »", async () => {
        const id = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        await depot.fermerCollecte(id, BILAN, "BOAMP injoignable.");
        expect(await banc.lireCollecte(id)).toEqual({ statut: "echouee", erreur: "BOAMP injoignable.", bilan: BILAN, fermee: true });
      });

      it("fermerCollecte enregistre la remarque de fin d'une collecte réussie, et rien sans remarque", async () => {
        const avec = (await depot.ouvrirCollecte({ declencheur: "manuel", lancePar: U1 }))!;
        await depot.fermerCollecte(avec, BILAN, undefined, "Clé d'API Claude absente : 2 offres attendent le tri par l'IA.");
        expect(await banc.lireCollecte(avec)).toEqual({ statut: "terminee", erreur: null, bilan: BILAN, fermee: true });
        expect(await banc.lireAvertissement(avec)).toBe("Clé d'API Claude absente : 2 offres attendent le tri par l'IA.");
        const sans = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        await depot.fermerCollecte(sans, BILAN);
        expect(await banc.lireAvertissement(sans)).toBeNull();
      });

      it("majProgression enregistre le bilan sans fermer la collecte", async () => {
        const id = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        expect(await banc.lireCollecte(id)).toEqual({ statut: "en_cours", erreur: null, bilan: BILAN_VIDE, fermee: false });
        await depot.majProgression(id, BILAN);
        expect(await banc.lireCollecte(id)).toEqual({ statut: "en_cours", erreur: null, bilan: BILAN, fermee: false });
      });

      it("enregistre la consommation de l'IA et son coût, à la progression comme à la fermeture", async () => {
        const id = (await depot.ouvrirCollecte({ declencheur: "manuel", lancePar: U1 }))!;
        const partiel: BilanCollecte = { ...BILAN, iaAppels: 4, iaJetonsEntree: 9_000, coutUsd: 0.0123 };
        await depot.majProgression(id, partiel);
        expect((await banc.lireCollecte(id))?.bilan).toEqual(partiel);
        // Coût devenu partiel en cours de route (modèle hors tarifs) : un minimum, marqué comme tel.
        const partiel2: BilanCollecte = { ...BILAN, coutUsd: 0.5, coutPartiel: true };
        await depot.fermerCollecte(id, partiel2);
        expect(await banc.lireCollecte(id)).toEqual({ statut: "terminee", erreur: null, bilan: partiel2, fermee: true });

        // Aucun appel : le coût mesuré vaut 0, distinct du nul « non mesuré ».
        const sansAppel = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        const zero: BilanCollecte = { ...BILAN_VIDE, nbRecus: 3, coutUsd: 0 };
        await depot.fermerCollecte(sansAppel, zero, "BOAMP injoignable.");
        expect(await banc.lireCollecte(sansAppel)).toEqual({ statut: "echouee", erreur: "BOAMP injoignable.", bilan: zero, fermee: true });
      });

      it("arrondit le coût à 4 décimales, comme la colonne numeric(10,4)", async () => {
        const id = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        await depot.majProgression(id, { ...BILAN, coutUsd: 0.123456 });
        expect((await banc.lireCollecte(id))?.bilan.coutUsd).toBe(0.1235);
        await depot.fermerCollecte(id, { ...BILAN, coutUsd: 0.00004 });
        expect((await banc.lireCollecte(id))?.bilan.coutUsd).toBe(0);
      });

      it("libère le verrou après 30 minutes sans activité, pas avant", async () => {
        const id = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        const avant = () => new Date(Date.now() - 30 * 60_000);
        await banc.reculerActivite(id, 29);
        expect(await depot.libererVerrousPerimes(avant())).toBe(0);
        expect((await banc.lireCollecte(id))?.statut).toBe("en_cours");

        await banc.reculerActivite(id, 31);
        expect(await depot.libererVerrousPerimes(avant())).toBe(1);
        expect(await banc.lireCollecte(id)).toEqual({ statut: "echouee", erreur: MESSAGE_PERIME, bilan: BILAN_VIDE, fermee: true });
        expect(await depot.ouvrirCollecte({ declencheur: "manuel", lancePar: U1 })).not.toBeNull();
      });

      it("majProgression rafraîchit l'activité : le verrou n'est pas libéré", async () => {
        const id = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        await banc.reculerActivite(id, 31);
        await depot.majProgression(id, BILAN);
        expect(await depot.libererVerrousPerimes(new Date(Date.now() - 30 * 60_000))).toBe(0);
        expect((await banc.lireCollecte(id))?.statut).toBe("en_cours");
        expect(await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null })).toBeNull();
      });

      it("fermerCollecte et majProgression sont sans effet sur une collecte libérée", async () => {
        const id = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        await banc.reculerActivite(id, 31);
        expect(await depot.libererVerrousPerimes(new Date(Date.now() - 30 * 60_000))).toBe(1);
        await depot.majProgression(id, BILAN);
        await depot.fermerCollecte(id, BILAN);
        expect(await banc.lireCollecte(id)).toEqual({ statut: "echouee", erreur: MESSAGE_PERIME, bilan: BILAN_VIDE, fermee: true });
      });

      it("dateDerniereCollecteReussie : jour de Paris de la dernière collecte terminée, null sans collecte terminée", async () => {
        expect(await depot.dateDerniereCollecteReussie()).toBeNull();
        const echouee = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        await depot.fermerCollecte(echouee, BILAN, "Panne.");
        expect(await depot.dateDerniereCollecteReussie()).toBeNull();
        const avant = jourParis.format(new Date());
        const reussie = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        await depot.fermerCollecte(reussie, BILAN);
        const apres = jourParis.format(new Date());
        expect([avant, apres]).toContain(await depot.dateDerniereCollecteReussie());
      });

      it("dateDerniereCollecteReussie ne retient que les collectes automatiques : une manuelle plus récente n'avance pas la date", async () => {
        const manuelleSeule = (await depot.ouvrirCollecte({ declencheur: "manuel", lancePar: U1 }))!;
        await depot.fermerCollecte(manuelleSeule, BILAN);
        expect(await depot.dateDerniereCollecteReussie()).toBeNull();

        const auto = (await depot.ouvrirCollecte({ declencheur: "auto", lancePar: null }))!;
        await depot.fermerCollecte(auto, BILAN);
        await banc.poserDebut(auto, "2026-11-20T06:00:00.000Z");
        const manuelle = (await depot.ouvrirCollecte({ declencheur: "manuel", lancePar: U1 }))!;
        await depot.fermerCollecte(manuelle, BILAN);
        expect(await depot.dateDerniereCollecteReussie()).toBe("2026-11-20");
      });
    });

    describe("lectures", () => {
      it("idwebConnus voit les offres et les écartées", async () => {
        await depot.enregistrerOffre(offreTest("26-000001"));
        await depot.ecarter(ecartTest("26-000002", { motif: "mots_cles", client: null, raison: null, confiance: null }));
        expect(await depot.idwebConnus(["26-000001", "26-000002", "26-000003"])).toEqual(new Set(["26-000001", "26-000002"]));
        expect(await depot.idwebConnus([])).toEqual(new Set());
      });

      it("motsClesActifs ignore les mots inactifs", async () => {
        await banc.ajouterMotCle("zz contrat depot actif", true);
        await banc.ajouterMotCle("zz contrat depot inactif", false);
        const mots = await depot.motsClesActifs();
        expect(mots).toContain("zz contrat depot actif");
        expect(mots).not.toContain("zz contrat depot inactif");
      });

      it("enregistrerOffre puis lireOffre rend l'offre à l'identique, date de parution vide comprise", async () => {
        const o = offreTest("26-000001", { dateParution: "", statut: "retenue", decidePar: U1, decideLe: "2026-11-26T09:30:00.000Z" });
        await depot.enregistrerOffre(o);
        expect(await depot.lireOffre("26-000001")).toEqual(o);
        const sansDates = offreTest("26-000002", { dateLimite: null, client: null, infosCles: null, confiance: null, classement: null });
        await depot.enregistrerOffre(sansDates);
        expect(await depot.lireOffre("26-000002")).toEqual(sansDates);
        expect(await depot.lireOffre("26-000404")).toBeNull();
      });

      it("enregistrerOffre remplace entièrement une offre existante", async () => {
        await depot.enregistrerOffre(offreTest("26-000001", { argumentaire: "Avant.", modifiee: false }));
        const remplacee = offreTest("26-000001", { objet: "Nouvel objet", argumentaire: null, modifiee: true, motsTrouves: [] });
        await depot.enregistrerOffre(remplacee);
        expect(await depot.lireOffre("26-000001")).toEqual(remplacee);
      });

      it("offresEnAttenteDeTri : seulement les offres en attente, par date de parution (sans date d'abord) puis numéro", async () => {
        await depot.enregistrerOffre(offreTest("26-000004", { statut: "en_attente_tri", dateParution: "2026-11-21" }));
        await depot.enregistrerOffre(offreTest("26-000003", { statut: "en_attente_tri", dateParution: "2026-11-20" }));
        await depot.enregistrerOffre(offreTest("26-000002", { statut: "en_attente_tri", dateParution: "2026-11-21" }));
        await depot.enregistrerOffre(offreTest("26-000005", { statut: "en_attente_tri", dateParution: "" }));
        await depot.enregistrerOffre(offreTest("26-000001", { statut: "a_decider" }));
        const offres = await depot.offresEnAttenteDeTri();
        expect(offres.map((o) => o.idweb)).toEqual(["26-000005", "26-000003", "26-000002", "26-000004"]);
        expect(offres[0]).toEqual(offreTest("26-000005", { statut: "en_attente_tri", dateParution: "" }));
      });

      it("offresADeciderExpirees ignore les dates nulles, les dates futures et les offres retenues", async () => {
        const maintenant = new Date("2026-12-01T12:00:00Z");
        await depot.enregistrerOffre(offreTest("26-000001", { dateLimite: "2026-12-01T11:59:00.000Z" }));
        await depot.enregistrerOffre(offreTest("26-000002", { dateLimite: null }));
        await depot.enregistrerOffre(offreTest("26-000003", { dateLimite: "2026-12-01T12:01:00.000Z" }));
        await depot.enregistrerOffre(
          offreTest("26-000004", { dateLimite: "2026-11-01T12:00:00.000Z", statut: "retenue", decidePar: U1, decideLe: "2026-11-02T08:00:00.000Z" }),
        );
        await depot.enregistrerOffre(offreTest("26-000005", { dateLimite: "2026-11-01T12:00:00.000Z", statut: "en_attente_tri" }));
        await depot.enregistrerOffre(offreTest("26-000006", { dateLimite: "2026-11-30T08:00:00.000Z" }));
        const expirees = await depot.offresADeciderExpirees(maintenant);
        expect(parIdweb(expirees)).toEqual(["26-000001", "26-000006"]);
        expect(expirees.find((o) => o.idweb === "26-000001")).toEqual(offreTest("26-000001", { dateLimite: "2026-12-01T11:59:00.000Z" }));
      });
    });

    describe("écritures conditionnelles", () => {
      it("majContenuSiStatut modifie le contenu mais jamais statut, decidePar ni decideLe", async () => {
        const o = offreTest("26-000001", { statut: "retenue", decidePar: U1, decideLe: "2026-11-26T09:30:00.000Z" });
        await depot.enregistrerOffre(o);
        const ok = await depot.majContenuSiStatut("26-000001", "retenue", {
          objet: "Objet rectifié",
          modifiee: true,
          dateLimite: "2027-02-01T11:00:00.000Z",
          statut: "a_decider",
          decidePar: U2,
          decideLe: "2026-11-27T10:00:00.000Z",
        });
        expect(ok).toBe(true);
        expect(await depot.lireOffre("26-000001")).toEqual({ ...o, objet: "Objet rectifié", modifiee: true, dateLimite: "2027-02-01T11:00:00.000Z" });
      });

      it("majContenuSiStatut renvoie false si le statut a changé ou si l'offre a disparu", async () => {
        const o = offreTest("26-000001");
        await depot.enregistrerOffre(o);
        expect(await depot.majContenuSiStatut("26-000001", "en_attente_tri", { objet: "Non" })).toBe(false);
        expect(await depot.lireOffre("26-000001")).toEqual(o);
        expect(await depot.majContenuSiStatut("26-000404", "a_decider", { objet: "Non" })).toBe(false);
        expect(await depot.lireOffre("26-000404")).toBeNull();
      });

      it("ecarter enregistre l'écart et supprime l'offre", async () => {
        await depot.enregistrerOffre(offreTest("26-000001"));
        const e = ecartTest("26-000001", { motif: "no_go", confiance: null, decidePar: U1 });
        await depot.ecarter(e);
        expect(await depot.lireOffre("26-000001")).toBeNull();
        const lu = await depot.lireEcart("26-000001");
        expect(lu).toEqual({ ...e, ecarteLe: expect.any(String) });
        expect(lu!.ecarteLe).not.toBe("");
        expect(await depot.lireEcart("26-000404")).toBeNull();
      });

      it("ecarter refuse un numéro déjà écarté", async () => {
        await depot.ecarter(ecartTest("26-000001"));
        await expect(depot.ecarter(ecartTest("26-000001", { raison: "Autre." }))).rejects.toThrow();
        expect((await depot.lireEcart("26-000001"))?.raison).toBe("Hors sujet.");
      });

      it("une écartée par mots-clés ne porte que son numéro", async () => {
        await expect(depot.ecarter(ecartTest("26-000001", { motif: "mots_cles", raison: null, regleId: null }))).rejects.toThrow();
        await expect(depot.ecarter(ecartTest("26-000002", { motif: "mots_cles", client: null }))).rejects.toThrow();
        expect(await depot.idwebConnus(["26-000001", "26-000002"])).toEqual(new Set());
        const seul: Ecart = { idweb: "26-000003", motif: "mots_cles", client: null, raison: null, regleId: null, confiance: null, decidePar: null };
        await depot.ecarter(seul);
        expect(await depot.lireEcart("26-000003")).toEqual({ ...seul, ecarteLe: expect.any(String) });
      });

      it("ecarterSiStatut n'écarte pas une offre passée dans un autre statut ni une offre absente", async () => {
        const o = offreTest("26-000001", { statut: "retenue", decidePar: U1, decideLe: "2026-11-26T09:30:00.000Z" });
        await depot.enregistrerOffre(o);
        expect(await depot.ecarterSiStatut(ecartTest("26-000001", { motif: "date_depassee" }), "a_decider")).toBe(false);
        expect(await depot.lireOffre("26-000001")).toEqual(o);
        expect(await depot.lireEcart("26-000001")).toBeNull();
        expect(await depot.ecarterSiStatut(ecartTest("26-000404", { motif: "date_depassee" }), "a_decider")).toBe(false);
        expect(await depot.lireEcart("26-000404")).toBeNull();
      });

      it("ecarterSiStatut écarte l'offre qui a encore le statut attendu", async () => {
        await depot.enregistrerOffre(offreTest("26-000001", { statut: "en_attente_tri" }));
        const e = ecartTest("26-000001", { motif: "date_depassee", confiance: null });
        expect(await depot.ecarterSiStatut(e, "en_attente_tri")).toBe(true);
        expect(await depot.lireOffre("26-000001")).toBeNull();
        expect(await depot.lireEcart("26-000001")).toEqual({ ...e, ecarteLe: expect.any(String) });
      });

      it("deciderSiADecider applique la décision une seule fois", async () => {
        const o = offreTest("26-000001");
        await depot.enregistrerOffre(o);
        const maj: Partial<Offre> = { statut: "retenue", decidePar: U1, decideLe: "2026-11-27T10:00:00.000Z" };
        expect(await depot.deciderSiADecider("26-000001", maj)).toBe(true);
        expect(await depot.lireOffre("26-000001")).toEqual({ ...o, ...maj });
        expect(await depot.deciderSiADecider("26-000001", { ...maj, decidePar: U2 })).toBe(false);
        expect((await depot.lireOffre("26-000001"))?.decidePar).toBe(U1);
        expect(await depot.deciderSiADecider("26-000404", maj)).toBe(false);
      });

      it("annulerGoSiRetenue remet l'offre à décider une seule fois", async () => {
        const o = offreTest("26-000001", { statut: "retenue", decidePar: U1, decideLe: "2026-11-27T10:00:00.000Z" });
        await depot.enregistrerOffre(o);
        expect(await depot.annulerGoSiRetenue("26-000001")).toBe(true);
        expect(await depot.lireOffre("26-000001")).toEqual({ ...o, statut: "a_decider", decidePar: null, decideLe: null });
        expect(await depot.annulerGoSiRetenue("26-000001")).toBe(false);
        expect(await depot.annulerGoSiRetenue("26-000404")).toBe(false);
      });
    });

    describe("règles", () => {
      it("creerRegle crée une règle active et non contestée, d'id croissant", async () => {
        const a = await regle("Écarter les travaux.");
        const b = await regle("Écarter les fournitures.");
        expect(b).toBeGreaterThan(a);
        expect(await banc.lireRegle(a)).toEqual({ active: true, contestee: false });
        expect(await banc.lireRegle(b)).toEqual({ active: true, contestee: false });
      });
    });

    describe("reprendreEcart", () => {
      it("supprime l'écart, insère l'offre, marque la règle de l'écart et renvoie l'écart supprimé", async () => {
        const r = await regle("Écarter les travaux.");
        const tireeDeCeNumero = await regle("Écarter les fournitures.", "26-000001");
        await depot.ecarter(ecartTest("26-000001", { regleId: r }));
        const lu = (await depot.lireEcart("26-000001"))!;
        const o = offreTest("26-000001", { reprise: true });
        expect(await depot.reprendreEcart(o, lu)).toEqual({ ecart: lu, reglesContestees: [r] });
        expect(await depot.lireEcart("26-000001")).toBeNull();
        expect(await depot.lireOffre("26-000001")).toEqual(o);
        expect(await banc.lireRegle(r)).toEqual({ active: true, contestee: true });
        // Écart « ia » : la règle tirée d'un NO-GO sur ce numéro n'est pas visée.
        expect(await banc.lireRegle(tireeDeCeNumero)).toEqual({ active: true, contestee: false });
      });

      it("réussit sur un écart aux champs nuls", async () => {
        const nul: Ecart = { idweb: "26-000001", motif: "ia", client: null, raison: null, regleId: null, confiance: null, decidePar: null };
        await depot.ecarter(nul);
        const lu = (await depot.lireEcart("26-000001"))!;
        expect(lu).toEqual({ ...nul, ecarteLe: expect.any(String) });
        const o = offreTest("26-000001", { client: null, reprise: true, dateParution: "" });
        expect(await depot.reprendreEcart(o, lu)).toEqual({ ecart: lu, reglesContestees: [] });
        expect(await depot.lireOffre("26-000001")).toEqual(o);
      });

      it("écart NO-GO : marque aussi les règles tirées de ce numéro, en ordre croissant", async () => {
        const autre = await regle("Autre règle.", "26-000999");
        const r1 = await regle("Première règle.", "26-000001");
        const r2 = await regle("Seconde règle.", "26-000001");
        await depot.ecarter(ecartTest("26-000001", { motif: "no_go", confiance: null, decidePar: U1 }));
        const repris = await depot.reprendreEcart(offreTest("26-000001", { reprise: true }), (await depot.lireEcart("26-000001"))!);
        expect(repris?.reglesContestees).toEqual([r1, r2]);
        expect(await banc.lireRegle(r1)).toEqual({ active: true, contestee: true });
        expect(await banc.lireRegle(r2)).toEqual({ active: true, contestee: true });
        expect(await banc.lireRegle(autre)).toEqual({ active: true, contestee: false });
      });

      it("échoue sans rien écrire si l'écart a changé depuis sa lecture, horodatage seul compris", async () => {
        const r = await regle("Écarter les travaux.");
        await depot.ecarter(ecartTest("26-000001", { regleId: r }));
        const lu = (await depot.lireEcart("26-000001"))!;
        const o = offreTest("26-000001", { reprise: true });
        expect(await depot.reprendreEcart(o, { ...lu, motif: "no_go" })).toBeNull();
        expect(await depot.reprendreEcart(o, { ...lu, client: null })).toBeNull();
        expect(await depot.reprendreEcart(o, { ...lu, confiance: null })).toBeNull();

        // Même écart ré-écrit entre-temps : seul l'horodatage diffère.
        await banc.poserEcarteLe("26-000001", "2026-11-27T09:00:00.000Z");
        expect(await depot.reprendreEcart(o, lu)).toBeNull();
        expect(await depot.lireOffre("26-000001")).toBeNull();
        expect(await depot.lireEcart("26-000001")).toEqual({ ...lu, ecarteLe: expect.any(String) });
        expect(await banc.lireRegle(r)).toEqual({ active: true, contestee: false });
        expect(await depot.reprendreEcart(offreTest("26-000002"), { ...lu, idweb: "26-000002" })).toBeNull();
      });

      it("compare l'horodatage tel que lu, à la microseconde", async () => {
        await depot.ecarter(ecartTest("26-000001"));
        await banc.poserEcarteLe("26-000001", "2026-11-20T10:00:00.123456Z");
        const lu = (await depot.lireEcart("26-000001"))!;
        const o = offreTest("26-000001", { reprise: true });
        // Passé par `Date`, l'horodatage perd ses microsecondes : ce n'est plus le même écart.
        expect(await depot.reprendreEcart(o, { ...lu, ecarteLe: new Date(lu.ecarteLe).toISOString() })).toBeNull();
        expect(await depot.reprendreEcart(o, lu)).toEqual({ ecart: lu, reglesContestees: [] });
      });

      it("échoue si une offre du même numéro existe, sans l'écraser", async () => {
        const r = await regle("Écarter les travaux.");
        await depot.ecarter(ecartTest("26-000001", { regleId: r }));
        const lu = (await depot.lireEcart("26-000001"))!;
        const existante = offreTest("26-000001", { statut: "retenue", decidePar: U1, decideLe: "2026-11-27T10:00:00.000Z" });
        await depot.enregistrerOffre(existante);
        expect(await depot.reprendreEcart(offreTest("26-000001", { reprise: true }), lu)).toBeNull();
        expect(await depot.lireOffre("26-000001")).toEqual(existante);
        expect(await depot.lireEcart("26-000001")).toEqual(lu);
        expect(await banc.lireRegle(r)).toEqual({ active: true, contestee: false });
      });

      it("deux reprises simultanées : une seule réussit", async () => {
        await depot.ecarter(ecartTest("26-000001", { motif: "no_go", confiance: null }));
        const lu = (await depot.lireEcart("26-000001"))!;
        const resultats = await Promise.all([
          depot.reprendreEcart(offreTest("26-000001", { resume: "Premier." }), lu),
          depot.reprendreEcart(offreTest("26-000001", { resume: "Second." }), lu),
        ]);
        expect(resultats.filter((x) => x !== null)).toHaveLength(1);
        const gagnant = resultats[0] !== null ? "Premier." : "Second.";
        expect((await depot.lireOffre("26-000001"))?.resume).toBe(gagnant);
      });
    });

    describe("lireFiche", () => {
      it("socle et règles actives seulement, par id croissant", async () => {
        const a = await regle("Écarter les travaux.");
        const b = await regle("Écarter les fournitures.");
        const c = await regle("Écarter l'informatique.");
        await banc.desactiverRegle(b);
        await banc.contesterRegle(c);
        const fiche = await depot.lireFiche();
        expect(fiche.socle).toBe(await banc.socle());
        expect(fiche.regles).toEqual([
          { id: a, texte: "Écarter les travaux.", origineIdweb: "26-999999" },
          { id: c, texte: "Écarter l'informatique.", origineIdweb: "26-999999" },
        ]);
        expect(fiche.decisions).toEqual([]);
      });

      it("30 décisions au plus, GO et NO-GO fusionnés, les plus récentes d'abord, départagées par numéro", async () => {
        const base = Date.UTC(2026, 9, 1, 8);
        const attendues: { date: number; idweb: string; decision: unknown }[] = [];
        for (let i = 0; i < 34; i++) {
          const idweb = `26-${String(100 + i).padStart(6, "0")}`;
          const date = new Date(base + i * 3_600_000).toISOString();
          if (i % 3 === 0) {
            await depot.ecarter(ecartTest(idweb, { motif: "no_go", raison: `Raison ${i}.`, confiance: null, decidePar: U1 }));
            await banc.poserEcarteLe(idweb, date);
            attendues.push({ date: Date.parse(date), idweb, decision: { sens: "no_go", idweb, client: `Acheteur ${idweb}`, raison: `Raison ${i}.` } });
          } else {
            const classement = i % 2 === 0 ? "peut_faire" : "peut_apprendre";
            const o = offreTest(idweb, { statut: "retenue", classement, decidePar: U1, decideLe: date });
            await depot.enregistrerOffre(o);
            attendues.push({ date: Date.parse(date), idweb, decision: { sens: "go", idweb, objet: o.objet, client: o.client, classement } });
          }
        }
        // Égalité de date : le numéro le plus grand d'abord.
        const egalite = new Date(base + 33 * 3_600_000).toISOString();
        await depot.enregistrerOffre(offreTest("26-000050", { statut: "retenue", client: null, decidePar: U1, decideLe: egalite }));
        attendues.push({
          date: Date.parse(egalite),
          idweb: "26-000050",
          decision: { sens: "go", idweb: "26-000050", objet: "Formation des managers 26-000050", client: null, classement: "peut_faire" },
        });
        await depot.ecarter(ecartTest("26-000900", { motif: "no_go", raison: null, client: null, confiance: null }));
        await banc.poserEcarteLe("26-000900", egalite);
        attendues.push({ date: Date.parse(egalite), idweb: "26-000900", decision: { sens: "no_go", idweb: "26-000900", client: null, raison: "" } });

        // Ne comptent pas : écart par l'IA, offres non retenues, même plus récents.
        const recent = new Date(base + 100 * 3_600_000).toISOString();
        await depot.ecarter(ecartTest("26-000800"));
        await banc.poserEcarteLe("26-000800", recent);
        await depot.enregistrerOffre(offreTest("26-000801", { decideLe: null }));
        await depot.enregistrerOffre(offreTest("26-000802", { statut: "en_attente_tri", classement: null }));

        attendues.sort((a, b) => b.date - a.date || (a.idweb < b.idweb ? 1 : -1));
        const fiche = await depot.lireFiche();
        expect(fiche.decisions).toHaveLength(30);
        expect(fiche.decisions).toEqual(attendues.slice(0, 30).map((x) => x.decision));
        expect(fiche.decisions[0]).toEqual({ sens: "no_go", idweb: "26-000900", client: null, raison: "" });
        expect(fiche.decisions[1]).toEqual({ sens: "no_go", idweb: "26-000133", client: "Acheteur 26-000133", raison: "Raison 33." });
        expect(fiche.decisions[2]).toMatchObject({ sens: "go", objet: "Formation des managers 26-000050" });
      });
    });
  });
}
