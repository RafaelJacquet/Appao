import { describe, expect, it, vi } from "vitest";
import { ErreurIa, type AppelIa } from "@/lib/ia/client";
import { annulerGo, deciderGo, deciderNoGo } from "./decision";
import { creerDepotMemoire, type RegleMemoire } from "./depot-memoire";
import type { Offre } from "./types";

const MAINTENANT = new Date("2026-11-27T08:00:00Z");
const PHRASE = "On ne fait pas de travaux, seulement du conseil.";
const REGLE = "Écarter si le marché porte sur des travaux.";
const REGLE_EXISTANTE: RegleMemoire = {
  id: 4,
  texte: "Écarter si le délai de réponse est inférieur à 10 jours.",
  active: true,
  contestee: false,
  origineIdweb: "26-000999",
  origineClient: null,
  originePhrase: "Trop court.",
  creePar: null,
  creeLe: "2026-11-20T10:00:00Z",
};

function offre(idweb: string, o: Partial<Offre> = {}): Offre {
  return {
    idweb,
    objet: "Réfection de la toiture du gymnase",
    client: "Commune de Vannes",
    dateParution: "2026-11-20",
    dateLimite: "2027-01-15T11:00:00.000Z",
    urlAvis: `https://www.boamp.fr/pages/avis/?q=idweb:${idweb}`,
    avis: { idweb, donnees: "avis complet" },
    texteAvis: "Réfection de la toiture du gymnase",
    motsTrouves: ["formation"],
    statut: "a_decider",
    classement: "peut_faire",
    resume: "La commune cherche une entreprise pour refaire la toiture.",
    infosCles: { lieu: "Vannes", modalite: "sur_place", dureeMarche: null, montantEstime: null },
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

function monter(offres: Offre[]) {
  return creerDepotMemoire(
    { offres: new Map(offres.map((o) => [o.idweb, o])), regles: [REGLE_EXISTANTE], socle: "FrenchFlair fait du conseil RH." },
    () => MAINTENANT,
  );
}

/** IA simulée qui répond après un tour de boucle (pour laisser les appels simultanés se croiser). */
function ia(reponse: unknown) {
  const fn = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 0));
    if (reponse instanceof Error) throw reponse;
    return reponse;
  });
  return fn as unknown as AppelIa & typeof fn;
}

describe("deciderGo", () => {
  it("GO : passe l'offre en retenue avec auteur et date", async () => {
    const depot = monter([offre("26-000001")]);
    const r = await deciderGo(depot, { idweb: "26-000001", par: "u-1", maintenant: MAINTENANT });
    expect(r.ok).toBe(true);
    expect(await depot.lireOffre("26-000001")).toEqual(
      offre("26-000001", { statut: "retenue", decidePar: "u-1", decideLe: MAINTENANT.toISOString() }),
    );
  });

  it("GO sur une offre déjà décidée : refus « Cette offre a déjà été décidée. »", async () => {
    const retenue = offre("26-000001", { statut: "retenue", decidePar: "u-2", decideLe: "2026-11-26T10:00:00.000Z" });
    const depot = monter([retenue]);
    const r = await deciderGo(depot, { idweb: "26-000001", par: "u-1", maintenant: MAINTENANT });
    expect(r).toEqual({ ok: false, message: "Cette offre a déjà été décidée." });
    expect(await depot.lireOffre("26-000001")).toEqual(retenue);

    // Offre déjà écartée par un NO-GO : même refus.
    await depot.ecarter({ idweb: "26-000002", motif: "no_go", client: "X", raison: PHRASE, regleId: null, confiance: null, decidePar: "u-2" });
    expect(await deciderGo(depot, { idweb: "26-000002", par: "u-1", maintenant: MAINTENANT })).toEqual({
      ok: false,
      message: "Cette offre a déjà été décidée.",
    });
  });
});

describe("deciderNoGo", () => {
  it("NO-GO sans phrase ou trop courte : refus, rien n'est modifié", async () => {
    const depot = monter([offre("26-000001")]);
    const appel = ia({ regle: REGLE });
    for (const phrase of ["", "   ", "Trop  cher", "  court \n\t "]) {
      const r = await deciderNoGo(depot, appel, { idweb: "26-000001", phrase, par: "u-1" });
      expect(r).toEqual({ ok: false, message: "Écrivez une phrase de justification (10 caractères au moins)." });
    }
    const longue = await deciderNoGo(depot, appel, { idweb: "26-000001", phrase: "a".repeat(301), par: "u-1" });
    expect(longue.ok).toBe(false);
    expect(appel).not.toHaveBeenCalled();
    expect(await depot.lireOffre("26-000001")).toEqual(offre("26-000001"));
    expect(depot.etat.ecarts.size).toBe(0);
    expect(depot.etat.regles).toEqual([REGLE_EXISTANTE]);
  });

  it("NO-GO : ne garde que numéro, client et phrase, et crée la règle déduite", async () => {
    const depot = monter([offre("26-000001")]);
    const appel = ia({ regle: REGLE });
    const r = await deciderNoGo(depot, appel, { idweb: "26-000001", phrase: `  ${PHRASE.replace(" ", "\n  ")} `, par: "u-1" });
    expect(r).toMatchObject({ ok: true, regle: REGLE });
    expect(r.message).toContain(REGLE);

    expect(await depot.lireOffre("26-000001")).toBeNull();
    expect(await depot.lireEcart("26-000001")).toEqual({
      idweb: "26-000001",
      motif: "no_go",
      client: "Commune de Vannes",
      raison: PHRASE,
      regleId: null,
      confiance: null,
      decidePar: "u-1",
      ecarteLe: MAINTENANT.toISOString(),
    });
    const actives = depot.etat.regles.filter((x) => x.active);
    expect(actives).toHaveLength(2);
    expect(depot.etat.regles[1]).toMatchObject({
      texte: REGLE,
      active: true,
      contestee: false,
      origineIdweb: "26-000001",
      origineClient: "Commune de Vannes",
      originePhrase: PHRASE,
      creePar: "u-1",
    });

    // L'IA a reçu l'offre encore complète, le socle et les règles existantes.
    const args = (appel.mock.calls[0] as unknown[])[0] as Parameters<AppelIa>[0];
    expect(args.utilisateur).toContain("Réfection de la toiture du gymnase");
    expect(args.utilisateur).toContain("La commune cherche une entreprise");
    expect(args.utilisateur).toContain(PHRASE);
    expect(args.utilisateur).toContain(REGLE_EXISTANTE.texte);
    expect(args.systeme).toContain("FrenchFlair fait du conseil RH.");
  });

  it("NO-GO aux bornes de la phrase : 10 et 300 caractères acceptés, 9 et 301 refusés", async () => {
    const depot = monter([offre("26-000001"), offre("26-000002")]);
    const neuf = "Hors cham"; // 9
    const dix = "Hors champ"; // 10
    const trois_cents = `${"Trop loin ".repeat(29)}Trop loin.`; // 300
    expect([neuf.length, dix.length, trois_cents.length]).toEqual([9, 10, 300]);

    expect(await deciderNoGo(depot, null, { idweb: "26-000001", phrase: neuf, par: "u-1" })).toEqual({
      ok: false,
      message: "Écrivez une phrase de justification (10 caractères au moins).",
    });
    expect(await deciderNoGo(depot, null, { idweb: "26-000001", phrase: `${trois_cents}x`, par: "u-1" })).toEqual({
      ok: false,
      message: "Raccourcissez la phrase de justification (300 caractères au plus).",
    });
    expect(depot.etat.ecarts.size).toBe(0);

    expect((await deciderNoGo(depot, null, { idweb: "26-000001", phrase: dix, par: "u-1" })).ok).toBe(true);
    expect((await depot.lireEcart("26-000001"))?.raison).toBe(dix);
    expect((await deciderNoGo(depot, null, { idweb: "26-000002", phrase: trois_cents, par: "u-1" })).ok).toBe(true);
    expect((await depot.lireEcart("26-000002"))?.raison).toBe(trois_cents);
  });

  it("NO-GO quand la règle ne peut pas être enregistrée : décision conservée, message qui le dit", async () => {
    const depot = monter([offre("26-000001")]);
    depot.creerRegle = async () => {
      throw new Error("insert or update on table regles_apprises violates constraint");
    };
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await deciderNoGo(depot, ia({ regle: REGLE }), { idweb: "26-000001", phrase: PHRASE, par: "u-1" });
    expect(r).toEqual({ ok: true, regle: null, message: "Le NO-GO est enregistré, mais la règle n'a pas pu l'être." });
    expect(journal).toHaveBeenCalledTimes(1);
    journal.mockRestore();
    expect(await depot.lireOffre("26-000001")).toBeNull();
    expect((await depot.lireEcart("26-000001"))?.motif).toBe("no_go");
    expect(depot.etat.regles).toEqual([REGLE_EXISTANTE]);
  });

  it("NO-GO quand l'IA ne propose pas de règle : décision enregistrée, 0 règle", async () => {
    const depot = monter([offre("26-000001")]);
    const r = await deciderNoGo(depot, ia({ regle: null }), { idweb: "26-000001", phrase: "Pas le temps cette semaine.", par: "u-1" });
    expect(r).toMatchObject({ ok: true, regle: null });
    expect(r.message).toBe("NO-GO enregistré. Aucune règle n'a été tirée de cette phrase.");
    expect((await depot.lireEcart("26-000001"))?.motif).toBe("no_go");
    expect(depot.etat.regles).toEqual([REGLE_EXISTANTE]);
  });

  it("NO-GO quand l'IA est en panne ou absente : décision enregistrée, message qui le dit", async () => {
    const depot = monter([offre("26-000001"), offre("26-000002"), offre("26-000003")]);
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});

    const panne = await deciderNoGo(depot, ia(new ErreurIa("Appel à l'API Claude en échec (529).", "api")), {
      idweb: "26-000001",
      phrase: PHRASE,
      par: "u-1",
    });
    expect(panne).toEqual({
      ok: true,
      regle: null,
      message: "NO-GO enregistré. L'IA n'a pas répondu : aucune règle n'a été tirée de cette phrase.",
    });
    expect(journal).toHaveBeenCalledTimes(1);
    journal.mockRestore();

    const absente = await deciderNoGo(depot, null, { idweb: "26-000002", phrase: PHRASE, par: "u-1" });
    expect(absente).toEqual({
      ok: true,
      regle: null,
      message: "NO-GO enregistré. Clé d'API Claude absente : aucune règle n'a été tirée de cette phrase.",
    });

    const sansCle = await deciderNoGo(depot, ia(new ErreurIa("Clé absente.", "sans_cle")), {
      idweb: "26-000003",
      phrase: PHRASE,
      par: "u-1",
    });
    expect(sansCle.message).toBe(absente.message);

    for (const id of ["26-000001", "26-000002", "26-000003"]) {
      expect(await depot.lireOffre(id)).toBeNull();
      expect((await depot.lireEcart(id))?.motif).toBe("no_go");
    }
    expect(depot.etat.regles).toEqual([REGLE_EXISTANTE]);
  });

  it("deux NO-GO simultanés sur la même offre : un seul écart, une seule règle", async () => {
    const depot = monter([offre("26-000001")]);
    const appel = ia({ regle: REGLE });
    const [a, b] = await Promise.all([
      deciderNoGo(depot, appel, { idweb: "26-000001", phrase: PHRASE, par: "u-1" }),
      deciderNoGo(depot, appel, { idweb: "26-000001", phrase: "Nous ne faisons jamais de travaux.", par: "u-2" }),
    ]);
    expect(appel).toHaveBeenCalledTimes(2); // les deux appels ont bien lu l'offre avant d'écarter
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    const refus = a.ok ? b : a;
    expect(refus).toEqual({ ok: false, message: "Cette offre a déjà été décidée." });
    expect(depot.etat.ecarts.size).toBe(1);
    expect(depot.etat.regles.filter((x) => x.texte === REGLE)).toHaveLength(1);
    const gagnant = a.ok ? "u-1" : "u-2";
    expect((await depot.lireEcart("26-000001"))?.decidePar).toBe(gagnant);
    expect(depot.etat.regles[1].creePar).toBe(gagnant);
  });

  it("NO-GO sur une offre retenue : refus, rien n'est modifié", async () => {
    const retenue = offre("26-000001", { statut: "retenue", decidePar: "u-2", decideLe: "2026-11-26T10:00:00.000Z" });
    const depot = monter([retenue]);
    const appel = ia({ regle: REGLE });
    const r = await deciderNoGo(depot, appel, { idweb: "26-000001", phrase: PHRASE, par: "u-1" });
    expect(r).toEqual({ ok: false, message: "Cette offre a déjà été décidée." });
    expect(appel).not.toHaveBeenCalled();
    expect(await depot.lireOffre("26-000001")).toEqual(retenue);
    expect(depot.etat.regles).toEqual([REGLE_EXISTANTE]);
  });
});

describe("annulerGo", () => {
  it("annuler un GO remet l'offre à décider", async () => {
    const depot = monter([offre("26-000001", { statut: "retenue", decidePar: "u-2", decideLe: "2026-11-26T10:00:00.000Z" })]);
    const r = await annulerGo(depot, { idweb: "26-000001" });
    expect(r.ok).toBe(true);
    expect(await depot.lireOffre("26-000001")).toEqual(offre("26-000001"));

    // Un NO-GO redevient possible.
    const n = await deciderNoGo(depot, null, { idweb: "26-000001", phrase: PHRASE, par: "u-1" });
    expect(n.ok).toBe(true);
  });

  it("annuler un GO sur une offre non retenue : refus", async () => {
    const depot = monter([offre("26-000001")]);
    const r = await annulerGo(depot, { idweb: "26-000001" });
    expect(r).toEqual({ ok: false, message: "Cette offre n'est pas retenue." });
    expect(await depot.lireOffre("26-000001")).toEqual(offre("26-000001"));
    expect(await annulerGo(depot, { idweb: "26-999999" })).toEqual({ ok: false, message: "Cette offre n'est pas retenue." });
  });
});
