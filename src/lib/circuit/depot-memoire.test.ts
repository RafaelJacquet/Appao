import { describe, expect, it } from "vitest";
import { contratDepot } from "../../../tests/db/contrat-depot";
import { creerDepotMemoire, type EcartMemoire, type RegleMemoire } from "./depot-memoire";
import type { Offre } from "./types";

contratDepot("mémoire", async () => {
  const depot = creerDepotMemoire({ socle: "Socle de test." });
  const { etat } = depot;
  const collecte = (id: number) => etat.collectes.find((c) => c.id === id);
  return {
    depot,
    async reculerActivite(id, minutes) {
      collecte(id)!.derniereActivite = new Date(Date.now() - minutes * 60_000).toISOString();
    },
    async poserEcarteLe(idweb, horodatage) {
      etat.ecarts.get(idweb)!.ecarteLe = horodatage;
    },
    async lireCollecte(id) {
      const c = collecte(id);
      return c ? { statut: c.statut, erreur: c.erreur, bilan: { ...c.bilan }, fermee: c.fin !== null } : null;
    },
    async lireAvertissement(id) {
      return collecte(id)?.avertissement ?? null;
    },
    async lireRegle(id) {
      const r = etat.regles.find((x) => x.id === id);
      return r ? { active: r.active, contestee: r.contestee } : null;
    },
    async desactiverRegle(id) {
      etat.regles.find((x) => x.id === id)!.active = false;
    },
    async contesterRegle(id) {
      etat.regles.find((x) => x.id === id)!.contestee = true;
    },
    async poserDebut(id, horodatage) {
      collecte(id)!.debut = horodatage;
    },
    async ajouterMotCle(mot, actif) {
      etat.motsCles.push({ mot, actif });
    },
    async socle() {
      return "Socle de test.";
    },
  };
});

function offre(idweb: string, o: Partial<Offre> = {}): Offre {
  return {
    idweb,
    objet: "Formation des managers",
    client: "Ville de Lyon",
    dateParution: "2026-11-20",
    dateLimite: null,
    urlAvis: `https://www.boamp.fr/pages/avis/?q=idweb:${idweb}`,
    avis: { idweb },
    texteAvis: "Formation des managers",
    motsTrouves: ["formation"],
    statut: "a_decider",
    classement: "peut_faire",
    resume: "Résumé.",
    infosCles: null,
    argumentaire: null,
    confiance: 70,
    avisIaDefavorable: null,
    modifiee: false,
    reprise: true,
    decidePar: null,
    decideLe: null,
    ...o,
  };
}

function ecart(idweb: string, motif: EcartMemoire["motif"], regleId: number | null = null): EcartMemoire {
  const seul = motif === "mots_cles" || motif === "rectificatif_orphelin";
  return {
    idweb,
    motif,
    client: seul ? null : "Ville de Lyon",
    raison: seul ? null : "Raison.",
    regleId,
    confiance: null,
    decidePar: null,
    ecarteLe: "2026-11-26T10:00:00Z",
  };
}

function regle(id: number, origineIdweb: string | null): RegleMemoire {
  return {
    id,
    texte: `Écarter si condition ${id}.`,
    active: true,
    contestee: false,
    origineIdweb,
    origineClient: null,
    originePhrase: null,
    creePar: null,
    creeLe: "2026-11-20T10:00:00Z",
  };
}

describe("creerDepotMemoire : reprendreEcart", () => {
  it("supprime l'écart, insère l'offre, marque la règle responsable et renvoie l'écart supprimé", async () => {
    const depot = creerDepotMemoire({
      ecarts: new Map([["26-000001", ecart("26-000001", "ia", 3)]]),
      regles: [regle(3, null), regle(4, "26-000001")],
    });
    const lu = (await depot.lireEcart("26-000001"))!;
    expect(lu).toEqual({ ...ecart("26-000001", "ia", 3) });
    const repris = await depot.reprendreEcart(offre("26-000001"), lu);
    expect(repris).toEqual({ ecart: lu, reglesContestees: [3] });
    expect(await depot.lireEcart("26-000001")).toBeNull();
    expect(await depot.lireOffre("26-000001")).toEqual(offre("26-000001"));
    // Écart « ia » : la règle tirée d'un éventuel NO-GO antérieur sur ce numéro n'est pas visée.
    expect(depot.etat.regles.map((r) => [r.id, r.contestee, r.active])).toEqual([
      [3, true, true],
      [4, false, true],
    ]);
  });

  it("reprise réussie sur un écart dont plusieurs champs sont nuls (deux nuls sont égaux)", async () => {
    const nul: EcartMemoire = { ...ecart("26-000001", "ia"), client: null, decidePar: null, regleId: null, confiance: null };
    const depot = creerDepotMemoire({ ecarts: new Map([["26-000001", nul]]) });
    const lu = (await depot.lireEcart("26-000001"))!;
    expect(lu).toMatchObject({ client: null, decidePar: null, regleId: null, confiance: null });
    const repris = await depot.reprendreEcart(offre("26-000001", { client: null }), lu);
    expect(repris).toEqual({ ecart: lu, reglesContestees: [] });
    expect(await depot.lireEcart("26-000001")).toBeNull();
    expect((await depot.lireOffre("26-000001"))?.reprise).toBe(true);
  });

  it("écart NO-GO : marque aussi les règles tirées de ce NO-GO", async () => {
    const depot = creerDepotMemoire({
      ecarts: new Map([["26-000001", ecart("26-000001", "no_go")]]),
      regles: [regle(2, "26-000999"), regle(5, "26-000001"), regle(7, "26-000001")],
    });
    const repris = await depot.reprendreEcart(offre("26-000001"), (await depot.lireEcart("26-000001"))!);
    expect(repris?.reglesContestees).toEqual([5, 7]);
    expect(depot.etat.regles.map((r) => r.contestee)).toEqual([false, true, true]);
  });

  it("renvoie null sans rien écrire si l'écart a disparu ou a changé depuis sa lecture", async () => {
    const depot = creerDepotMemoire({
      ecarts: new Map([["26-000001", ecart("26-000001", "ia", 3)]]),
      regles: [regle(3, null)],
    });
    const lu = (await depot.lireEcart("26-000001"))!;
    // Mêmes champs, autre horodatage : écart ré-écrit entre-temps.
    expect(await depot.reprendreEcart(offre("26-000001"), { ...lu, ecarteLe: "2026-11-27T09:00:00.000Z" })).toBeNull();
    expect(await depot.reprendreEcart(offre("26-000001"), { ...lu, motif: "no_go" })).toBeNull();
    expect(await depot.reprendreEcart(offre("26-000002"), { ...lu, idweb: "26-000002" })).toBeNull();
    expect(depot.etat.offres.size).toBe(0);
    expect(await depot.lireEcart("26-000001")).toEqual(lu);
    expect(depot.etat.regles[0].contestee).toBe(false);
  });

  it("deux reprises simultanées : une seule réussit, la seconde n'écrase pas l'offre", async () => {
    const depot = creerDepotMemoire({ ecarts: new Map([["26-000001", ecart("26-000001", "no_go")]]) });
    const lu = (await depot.lireEcart("26-000001"))!;
    const [a, b] = await Promise.all([
      depot.reprendreEcart(offre("26-000001", { resume: "Premier." }), lu),
      depot.reprendreEcart(offre("26-000001", { resume: "Second." }), lu),
    ]);
    expect(a).not.toBeNull();
    expect(b).toBeNull();
    expect((await depot.lireOffre("26-000001"))?.resume).toBe("Premier.");
  });

  it("n'écrase jamais une offre du même numéro déjà présente", async () => {
    const depot = creerDepotMemoire({
      offres: new Map([["26-000001", offre("26-000001", { statut: "retenue", decidePar: "u-1" })]]),
      ecarts: new Map([["26-000001", ecart("26-000001", "ia")]]),
    });
    expect(await depot.reprendreEcart(offre("26-000001"), (await depot.lireEcart("26-000001"))!)).toBeNull();
    expect((await depot.lireOffre("26-000001"))?.statut).toBe("retenue");
    expect(await depot.lireEcart("26-000001")).not.toBeNull();
  });
});

describe("creerDepotMemoire : état initial", () => {
  it("copie les règles fournies : les modifier dans le dépôt ne touche pas l'appelant", async () => {
    const r = regle(3, null);
    const depot = creerDepotMemoire({ regles: [r] });
    depot.etat.regles[0].contestee = true;
    expect(depot.etat.regles[0].contestee).toBe(true);
    expect(r.contestee).toBe(false);
  });
});
