import { describe, expect, it, vi } from "vitest";
import { normaliserAvis, type AvisBoamp } from "@/lib/boamp/avis";
import { ErreurBoamp } from "@/lib/boamp/client";
import { ErreurIa, type AppelIa } from "@/lib/ia/client";
import type { ResultatTri } from "@/lib/ia/schemas";
import { creerDepotMemoire, type EcartMemoire, type RegleMemoire } from "./depot-memoire";
import { reprendreOffre } from "./reprise";
import { deciderNoGo } from "./decision";
import type { Ecart, Offre } from "./types";

const REGLE: RegleMemoire = {
  id: 3,
  texte: "Écarter si le marché porte sur des travaux.",
  active: true,
  contestee: false,
  origineIdweb: "26-000999",
  origineClient: null,
  originePhrase: "On ne fait pas de travaux.",
  creePar: null,
  creeLe: "2026-11-20T10:00:00Z",
};

const reponseFaire: ResultatTri = {
  classement: "peut_faire",
  confiance: 82,
  resume: "La ville cherche une formation à l'accueil des publics handicapés.",
  infosCles: { lieu: "Rennes", modalite: "sur_place", dureeMarche: "12 mois", montantEstime: null },
  argumentaire: null,
  raisonRefus: null,
  regleId: null,
};

function avis(idweb: string): AvisBoamp {
  const a = normaliserAvis({
    idweb,
    objet: "Formation des agents à l'accueil du public en situation de handicap",
    nature: "APPEL_OFFRE",
    etat: "INITIAL",
    nomacheteur: "Ville de Rennes",
    dateparution: "2026-11-26",
    datelimitereponse: "2027-01-15T12:00:00+01:00",
    donnees: JSON.stringify({ lieu: "Rennes" }),
  });
  if (!a) throw new Error("avis de test invalide");
  return a;
}

function ecart(idweb: string, o: Partial<Ecart> = {}): EcartMemoire {
  return {
    idweb,
    motif: "ia",
    client: "Ville de Rennes",
    raison: "Marché de travaux.",
    regleId: null,
    confiance: 85,
    decidePar: null,
    ecarteLe: "2026-11-26T10:00:00Z",
    ...o,
  };
}

function ia(reponse: unknown) {
  const fn = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 0));
    if (reponse instanceof Error) throw reponse;
    return reponse;
  });
  return fn as unknown as AppelIa & typeof fn;
}

function monter(
  ecarts: EcartMemoire[],
  o: { appelIa?: AppelIa | null; boamp?: AvisBoamp | null | Error; regles?: RegleMemoire[]; offres?: Offre[] } = {},
) {
  const depot = creerDepotMemoire({
    offres: new Map((o.offres ?? []).map((x) => [x.idweb, x])),
    ecarts: new Map(ecarts.map((e) => [e.idweb, e])),
    regles: [REGLE, ...(o.regles ?? [])],
    motsCles: [
      { mot: "formation", actif: true },
      { mot: "handicap", actif: true },
    ],
  });
  const recupererAvisParIdweb = vi.fn(async (id: string) => {
    const r = o.boamp === undefined ? avis(id) : o.boamp;
    if (r instanceof Error) throw r;
    return r;
  });
  const appelIa = o.appelIa === undefined ? ia(reponseFaire) : o.appelIa;
  return { depot, recupererAvisParIdweb, appelIa, d: { depot, appelIa, recupererAvisParIdweb } };
}

describe("reprendreOffre", () => {
  it("reprendre une offre écartée par l'IA : revient à décider, marquée reprise, écart supprimé", async () => {
    const { depot, recupererAvisParIdweb, appelIa, d } = monter([ecart("26-000001")]);
    const r = await reprendreOffre(d, { idweb: "26-000001" });
    expect(r).toMatchObject({ ok: true, reglesContestees: [] });
    expect(recupererAvisParIdweb).toHaveBeenCalledWith("26-000001");
    expect(appelIa).toHaveBeenCalledTimes(1);

    expect(await depot.lireEcart("26-000001")).toBeNull();
    const a = avis("26-000001");
    expect(await depot.lireOffre("26-000001")).toEqual({
      idweb: "26-000001",
      objet: a.objet,
      client: "Ville de Rennes",
      dateParution: "2026-11-26",
      dateLimite: a.dateLimite,
      urlAvis: a.urlAvis,
      avis: a.brut,
      texteAvis: a.texte,
      motsTrouves: ["formation", "handicap"],
      statut: "a_decider",
      classement: "peut_faire",
      resume: reponseFaire.resume,
      infosCles: reponseFaire.infosCles,
      argumentaire: null,
      confiance: 82,
      avisIaDefavorable: null,
      modifiee: false,
      reprise: true,
      decidePar: null,
      decideLe: null,
    });
    expect(depot.etat.regles[0].contestee).toBe(false);
  });

  it("reprendre une offre écartée par un NO-GO : revient à décider", async () => {
    const { depot, d } = monter([ecart("26-000001", { motif: "no_go", raison: "Pas pour nous.", decidePar: "u-2", confiance: null })]);
    const r = await reprendreOffre(d, { idweb: "26-000001" });
    expect(r.ok).toBe(true);
    expect((await depot.lireOffre("26-000001"))?.statut).toBe("a_decider");
    expect(await depot.lireEcart("26-000001")).toBeNull();
  });

  it("reprendre marque la règle responsable comme contestée", async () => {
    const { depot, d } = monter([ecart("26-000001", { regleId: 3 })]);
    const r = await reprendreOffre(d, { idweb: "26-000001" });
    expect(r).toMatchObject({ ok: true, reglesContestees: [3] });
    expect(r.message).toContain("L'administrateur verra que la règle n° 3 est contestée.");
    expect(depot.etat.regles[0]).toMatchObject({ id: 3, contestee: true, active: true });
    expect(REGLE.contestee).toBe(false); // le dépôt a copié la règle fournie
  });

  it("reprendre une offre écartée par un NO-GO marque contestée la règle tirée de ce NO-GO", async () => {
    const tiree: RegleMemoire = { ...REGLE, id: 5, texte: "Écarter si l'acheteur est la Ville de Rennes.", origineIdweb: "26-000001" };
    const autre: RegleMemoire = { ...REGLE, id: 6, texte: "Écarter si le marché dure plus de 4 ans.", origineIdweb: "26-000777" };
    const { depot, d } = monter(
      [ecart("26-000001", { motif: "no_go", raison: "Pas Rennes.", decidePar: "u-2", confiance: null })],
      { regles: [tiree, autre] },
    );
    const r = await reprendreOffre(d, { idweb: "26-000001" });
    expect(r).toMatchObject({ ok: true, reglesContestees: [5] });
    expect(depot.etat.regles.map((x) => [x.id, x.contestee, x.active])).toEqual([
      [3, false, true],
      [5, true, true],
      [6, false, true],
    ]);
  });

  it("reprendre une offre écartée par mots-clés : refus", async () => {
    const numeroSeul = { client: null, raison: null, regleId: null, confiance: null };
    const { depot, recupererAvisParIdweb, appelIa, d } = monter([
      ecart("26-000001", { motif: "mots_cles", ...numeroSeul }),
      ecart("26-000002", { motif: "rectificatif_orphelin", ...numeroSeul }),
    ]);
    for (const idweb of ["26-000001", "26-000002"]) {
      const r = await reprendreOffre(d, { idweb });
      expect(r).toEqual({ ok: false, message: "Cette offre ne peut pas être reprise : seul son numéro a été conservé." });
      expect(await depot.lireEcart(idweb)).not.toBeNull();
    }
    expect(recupererAvisParIdweb).not.toHaveBeenCalled();
    expect(appelIa).not.toHaveBeenCalled();
    expect(depot.etat.offres.size).toBe(0);
  });

  it("reprendre une offre écartée pour date limite dépassée : refus", async () => {
    const { depot, recupererAvisParIdweb, d } = monter([
      ecart("26-000001", { motif: "date_depassee", raison: "Date limite dépassée", confiance: null }),
    ]);
    expect(await reprendreOffre(d, { idweb: "26-000001" })).toEqual({
      ok: false,
      message: "Cette offre ne peut pas être reprise : sa date limite est dépassée.",
    });
    expect(recupererAvisParIdweb).not.toHaveBeenCalled();
    expect(await depot.lireEcart("26-000001")).not.toBeNull();
    expect(depot.etat.offres.size).toBe(0);
  });

  it("reprendre quand une offre du même numéro est déjà à décider : refus, rien n'est modifié", async () => {
    const existante: Offre = {
      idweb: "26-000001",
      objet: "Offre déjà présente",
      client: "Ville de Rennes",
      dateParution: "2026-11-20",
      dateLimite: null,
      urlAvis: "https://www.boamp.fr/pages/avis/?q=idweb:26-000001",
      avis: {},
      texteAvis: "Offre déjà présente",
      motsTrouves: ["formation"],
      statut: "a_decider",
      classement: "peut_faire",
      resume: "Déjà là.",
      infosCles: null,
      argumentaire: null,
      confiance: 70,
      avisIaDefavorable: null,
      modifiee: false,
      reprise: false,
      decidePar: null,
      decideLe: null,
    };
    const { depot, d } = monter([ecart("26-000001", { regleId: 3 })], { offres: [existante] });
    expect(await reprendreOffre(d, { idweb: "26-000001" })).toEqual({
      ok: false,
      message: "Cette offre a changé entre-temps. Rechargez la page.",
    });
    expect(await depot.lireOffre("26-000001")).toEqual(existante);
    expect(await depot.lireEcart("26-000001")).not.toBeNull();
    expect(depot.etat.regles[0].contestee).toBe(false);
  });

  it("reprendre une offre qui n'est pas écartée : refus", async () => {
    const { d } = monter([]);
    expect(await reprendreOffre(d, { idweb: "26-000001" })).toEqual({
      ok: false,
      message: "Cette offre n'est pas dans les offres écartées.",
    });
  });

  it("reprendre quand l'avis a disparu du BOAMP : refus « L'avis n'est plus disponible sur le BOAMP. », écart conservé", async () => {
    const { depot, appelIa, d } = monter([ecart("26-000001", { regleId: 3 })], { boamp: null });
    const r = await reprendreOffre(d, { idweb: "26-000001" });
    expect(r).toEqual({ ok: false, message: "L'avis n'est plus disponible sur le BOAMP." });
    expect(await depot.lireEcart("26-000001")).toEqual({
      idweb: "26-000001",
      motif: "ia",
      client: "Ville de Rennes",
      raison: "Marché de travaux.",
      regleId: 3,
      confiance: 85,
      decidePar: null,
      ecarteLe: "2026-11-26T10:00:00Z",
    });
    expect(depot.etat.offres.size).toBe(0);
    expect(appelIa).not.toHaveBeenCalled();
    expect(depot.etat.regles[0].contestee).toBe(false);
  });

  it("reprendre quand le BOAMP ne répond pas : refus au message fixe, détail au journal, écart conservé", async () => {
    const { depot, d } = monter([ecart("26-000001")], { boamp: new ErreurBoamp("fetch failed: getaddrinfo ENOTFOUND") });
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await reprendreOffre(d, { idweb: "26-000001" });
    expect(r).toEqual({ ok: false, message: "Le BOAMP ne répond pas. Réessayez plus tard." });
    expect(journal).toHaveBeenCalledTimes(1);
    expect(String(journal.mock.calls[0][1])).toContain("ENOTFOUND");
    journal.mockRestore();
    expect(await depot.lireEcart("26-000001")).not.toBeNull();
    expect(depot.etat.offres.size).toBe(0);
  });

  it("reprendre d'un écart par l'IA : la fiche envoyée exclut la règle appliquée et celles tirées de ce numéro", async () => {
    const tiree: RegleMemoire = { ...REGLE, id: 5, texte: "Écarter si l'acheteur est la Ville de Rennes.", origineIdweb: "26-000001" };
    const autre: RegleMemoire = { ...REGLE, id: 6, texte: "Écarter si le marché dure plus de 4 ans.", origineIdweb: "26-000777" };
    const appelIa = ia(reponseFaire);
    const { d } = monter([ecart("26-000001", { regleId: 3 })], { regles: [tiree, autre], appelIa });
    expect((await reprendreOffre(d, { idweb: "26-000001" })).ok).toBe(true);
    const args = (appelIa.mock.calls[0] as unknown[])[0] as Parameters<AppelIa>[0];
    expect(args.systeme).not.toContain(REGLE.texte);
    expect(args.systeme).not.toContain(tiree.texte);
    expect(args.systeme).toContain(autre.texte);
  });

  it("reprendre d'un NO-GO : la fiche envoyée exclut ce NO-GO des décisions récentes, pas les autres", async () => {
    const repris = ecart("26-000001", { motif: "no_go", raison: "Pas pour nous cette fois.", decidePar: "u-2", confiance: null, ecarteLe: "2026-11-26T10:00:00Z" });
    const autreNoGo = ecart("26-000002", { motif: "no_go", raison: "Hors de notre champ.", decidePar: "u-2", confiance: null, ecarteLe: "2026-11-25T10:00:00Z" });
    const appelIa = ia(reponseFaire);
    const { d } = monter([repris, autreNoGo], { appelIa });
    expect((await reprendreOffre(d, { idweb: "26-000001" })).ok).toBe(true);
    const args = (appelIa.mock.calls[0] as unknown[])[0] as Parameters<AppelIa>[0];
    expect(args.systeme).not.toContain("Pas pour nous cette fois.");
    expect(args.systeme).toContain("Hors de notre champ.");
  });

  it("reprendre ne peut pas ré-écarter l'offre", async () => {
    const appelIa = ia({
      ...reponseFaire,
      classement: "ne_peut_pas",
      confiance: 85,
      raisonRefus: "Marché de travaux.",
      regleId: 3,
    });
    const { depot, d } = monter([ecart("26-000001", { regleId: 3 })], { appelIa });
    const r = await reprendreOffre(d, { idweb: "26-000001" });
    expect(r.ok).toBe(true);
    const args = (appelIa.mock.calls[0] as unknown[])[0] as Parameters<AppelIa>[0];
    // La règle de l'écart repris n'est pas soumise à l'IA (elle est contestée).
    expect(args.systeme).not.toContain(REGLE.texte);
    expect(await depot.lireEcart("26-000001")).toBeNull();
    // La raison du refus évité n'est que l'avis défavorable : pas d'argumentaire.
    expect(await depot.lireOffre("26-000001")).toMatchObject({
      statut: "a_decider",
      classement: "peut_apprendre",
      reprise: true,
      argumentaire: null,
      avisIaDefavorable: "Marché de travaux.",
    });
    expect((await depot.lireOffre("26-000001"))!.confiance).toBeLessThanOrEqual(40);
  });

  it("reprendre sans clé d'API : reprise sans résumé, peut apprendre, confiance nulle", async () => {
    for (const appelIa of [null, ia(new ErreurIa("Clé absente.", "sans_cle"))]) {
      const { depot, d } = monter([ecart("26-000001", { regleId: 3 })], { appelIa });
      const r = await reprendreOffre(d, { idweb: "26-000001" });
      expect(r).toMatchObject({ ok: true, reglesContestees: [3] });
      expect(r.message).toContain("Clé d'API Claude absente");
      expect(await depot.lireOffre("26-000001")).toMatchObject({
        statut: "a_decider",
        classement: "peut_apprendre",
        resume: null,
        infosCles: null,
        argumentaire: null,
        confiance: null,
        reprise: true,
      });
      expect(await depot.lireEcart("26-000001")).toBeNull();
    }
  });

  it("reprendre quand l'IA est en panne : refus, écart conservé", async () => {
    const { depot, d } = monter([ecart("26-000001", { regleId: 3 })], {
      appelIa: ia(new ErreurIa("Appel à l'API Claude en échec (529).", "api")),
    });
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await reprendreOffre(d, { idweb: "26-000001" });
    expect(r).toEqual({ ok: false, message: "L'IA n'a pas pu reclasser l'offre. Réessayez plus tard." });
    expect(journal).toHaveBeenCalledTimes(1);
    journal.mockRestore();
    expect(await depot.lireEcart("26-000001")).not.toBeNull();
    expect(depot.etat.offres.size).toBe(0);
    expect(depot.etat.regles[0].contestee).toBe(false);
  });

  it("deux reprises simultanées : une seule réussit", async () => {
    const { depot, appelIa, d } = monter([ecart("26-000001", { regleId: 3 })]);
    const [a, b] = await Promise.all([reprendreOffre(d, { idweb: "26-000001" }), reprendreOffre(d, { idweb: "26-000001" })]);
    expect(appelIa).toHaveBeenCalledTimes(2);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(a.ok ? b : a).toEqual({ ok: false, message: "Cette offre a changé entre-temps. Rechargez la page." });
    expect(depot.etat.offres.size).toBe(1);
    expect(depot.etat.ecarts.size).toBe(0);
  });

  it("une reprise lente n'efface pas un NO-GO posé entre-temps", async () => {
    // A lance la reprise ; son tri par l'IA reste bloqué jusqu'à `libererA`.
    let libererA!: () => void;
    let iaAppelee!: () => void;
    const appelA = new Promise<void>((r) => (iaAppelee = r));
    const iaLente = vi.fn(async () => {
      iaAppelee();
      await new Promise<void>((r) => (libererA = r));
      return reponseFaire;
    }) as unknown as AppelIa;
    const { depot, d } = monter([ecart("26-000001", { regleId: 3 })]);
    const repriseA = reprendreOffre({ ...d, appelIa: iaLente }, { idweb: "26-000001" });
    await appelA;

    // B reprend l'offre, puis C la passe en NO-GO.
    expect((await reprendreOffre(d, { idweb: "26-000001" })).ok).toBe(true);
    const noGo = await deciderNoGo(depot, null, { idweb: "26-000001", phrase: "Hors de notre champ.", par: "u-3" });
    expect(noGo.ok).toBe(true);
    const ecartC = await depot.lireEcart("26-000001");

    libererA();
    expect(await repriseA).toEqual({ ok: false, message: "Cette offre a changé entre-temps. Rechargez la page." });
    expect(await depot.lireEcart("26-000001")).toEqual(ecartC);
    expect(ecartC).toMatchObject({ motif: "no_go", decidePar: "u-3", raison: "Hors de notre champ." });
    expect(await depot.lireOffre("26-000001")).toBeNull();
  });
});
