import { describe, expect, it, vi } from "vitest";
import type { AvisBoamp } from "@/lib/boamp/avis";
import { ErreurIa, type AppelIa } from "./client";
import { assemblerFiche, type FicheContexte } from "./fiche-contexte";
import type { ResultatTri } from "./schemas";
import { trierOffre } from "./tri";

const avis: AvisBoamp = {
  idweb: "26-000001",
  objet: "Formation des managers à l'inclusion du handicap",
  client: "Région Bretagne",
  dateParution: "2026-11-27",
  dateLimite: "2027-01-10T12:00:00+01:00",
  urlAvis: "https://www.boamp.fr/pages/avis/?q=idweb:26-000001",
  nature: "APPEL_OFFRE",
  etat: null,
  idwebOrigine: null,
  idwebLies: [],
  descripteurs: ["Formation professionnelle"],
  brut: {},
  texte: "Formation des managers à l'inclusion du handicap\nFormation professionnelle\nLieu : Rennes",
};

const fiche: FicheContexte = {
  socle: "FrenchFlair fait du conseil et de la formation en diversité et inclusion, handicap, QVCT.",
  regles: [{ id: 7, texte: "Écarter si le marché porte sur des travaux." }],
  decisions: [],
};

const base: ResultatTri = {
  classement: "peut_faire",
  confiance: 82,
  resume: "La Région Bretagne cherche un organisme pour former ses managers à l'inclusion du handicap.",
  infosCles: { lieu: "Rennes", modalite: "sur_place", dureeMarche: "12 mois", montantEstime: null },
  argumentaire: null,
  raisonRefus: null,
  regleId: null,
};

/** AppelIa simulé : renvoie la réponse donnée et garde trace des arguments reçus. */
function simuler(reponse: unknown) {
  return vi.fn(async () => reponse) as unknown as AppelIa & ReturnType<typeof vi.fn>;
}

describe("trierOffre", () => {
  it("renvoie le résultat de l'IA tel quel quand il est cohérent", async () => {
    const apprendre: ResultatTri = {
      ...base,
      classement: "peut_apprendre",
      confiance: 55,
      argumentaire: "Le volet QVCT est proche de nos formations.",
    };
    await expect(trierOffre(avis, fiche, simuler(base))).resolves.toEqual(base);
    await expect(trierOffre(avis, fiche, simuler(apprendre))).resolves.toEqual(apprendre);
    const refus: ResultatTri = { ...base, classement: "ne_peut_pas", raisonRefus: "Marché de travaux.", regleId: 7 };
    await expect(trierOffre(avis, fiche, simuler(refus))).resolves.toEqual(refus);
  });

  it("borne la confiance entre 0 et 100", async () => {
    expect((await trierOffre(avis, fiche, simuler({ ...base, confiance: 140 }))).confiance).toBe(100);
    expect((await trierOffre(avis, fiche, simuler({ ...base, confiance: -3 }))).confiance).toBe(0);
  });

  it("ignore un regleId absent de la fiche", async () => {
    const reponse = { ...base, classement: "ne_peut_pas", raisonRefus: "Hors métier.", regleId: 99 };
    const r = await trierOffre(avis, fiche, simuler(reponse));
    expect(r.regleId).toBeNull();
    expect(r.classement).toBe("ne_peut_pas");
  });

  it("rejette ne_peut_pas sans raison", async () => {
    for (const raisonRefus of [null, "   "]) {
      const appel = simuler({ ...base, classement: "ne_peut_pas", raisonRefus });
      await expect(trierOffre(avis, fiche, appel)).rejects.toMatchObject({
        name: "ErreurIa",
        motif: "sortie_invalide",
      });
    }
  });

  it("rejette peut_apprendre sans argumentaire", async () => {
    for (const argumentaire of [null, ""]) {
      const appel = simuler({ ...base, classement: "peut_apprendre", argumentaire });
      const erreur = await trierOffre(avis, fiche, appel).catch((e: unknown) => e);
      expect(erreur).toBeInstanceOf(ErreurIa);
      expect((erreur as ErreurIa).motif).toBe("sortie_invalide");
    }
  });

  it("avec interdireRefus, transforme ne_peut_pas en peut_apprendre à confiance ≤ 40, sans argumentaire", async () => {
    const reponse = { ...base, classement: "ne_peut_pas", confiance: 90, raisonRefus: "Marché de travaux.", regleId: 7 };
    const r = await trierOffre(avis, fiche, simuler(reponse), { interdireRefus: true });
    expect(r.classement).toBe("peut_apprendre");
    expect(r.confiance).toBe(40);
    // La raison du refus n'est pas « ce que FrenchFlair y apprendrait » : elle n'est que dans refusEvite.
    expect(r.argumentaire).toBeNull();
    expect(r.refusEvite).toBe("Marché de travaux.");
    expect(r.raisonRefus).toBeNull();
    expect(r.regleId).toBeNull();

    const basse = await trierOffre(avis, fiche, simuler({ ...reponse, confiance: 25 }), { interdireRefus: true });
    expect(basse.confiance).toBe(25);

    const sansEffet = await trierOffre(avis, fiche, simuler(base), { interdireRefus: true });
    expect(sansEffet).toEqual(base);
  });

  it("avec interdireRefus, signale dans refusEvite la raison du refus évité, et seulement dans ce cas", async () => {
    const reponse = { ...base, classement: "ne_peut_pas", confiance: 90, raisonRefus: "Marché de travaux.", regleId: 7 };
    const evite = await trierOffre(avis, fiche, simuler(reponse), { interdireRefus: true });
    expect(evite.refusEvite).toBe("Marché de travaux.");

    const apprendre = { ...base, classement: "peut_apprendre", confiance: 30, argumentaire: "Volet QVCT proche." };
    const vraiApprendre = await trierOffre(avis, fiche, simuler(apprendre), { interdireRefus: true });
    expect(vraiApprendre.refusEvite).toBeUndefined();

    const sansOption = await trierOffre(avis, fiche, simuler(reponse));
    expect(sansOption.refusEvite).toBeUndefined();
  });

  it("ramène à null les champs propres à un autre classement", async () => {
    const parasites = { argumentaire: "Parasite.", raisonRefus: "Parasite.", regleId: 7 };
    const faire = await trierOffre(avis, fiche, simuler({ ...base, ...parasites }));
    expect(faire).toEqual(base);

    const apprendre = await trierOffre(
      avis,
      fiche,
      simuler({ ...base, ...parasites, classement: "peut_apprendre", argumentaire: "Proche de nos métiers." }),
    );
    expect(apprendre).toMatchObject({ argumentaire: "Proche de nos métiers.", raisonRefus: null, regleId: null });

    const refus = await trierOffre(
      avis,
      fiche,
      simuler({ ...base, ...parasites, classement: "ne_peut_pas", raisonRefus: "Marché de travaux." }),
    );
    expect(refus).toMatchObject({ argumentaire: null, raisonRefus: "Marché de travaux.", regleId: 7 });
  });

  it("donne la date de parution, la date limite et la date du jour dans le message utilisateur, heure de Paris", async () => {
    const appel = simuler(base);
    // 23 h 30 UTC le 31 décembre = 1er janvier à 0 h 30 à Paris.
    await trierOffre(avis, fiche, appel, { maintenant: new Date("2026-12-31T23:30:00Z") });
    const args = appel.mock.calls[0][0] as Parameters<AppelIa>[0];
    expect(args.utilisateur).toContain("Date de parution : vendredi 27 novembre 2026");
    expect(args.utilisateur).toContain("Date limite de réponse : dimanche 10 janvier 2027 à 12:00");
    expect(args.utilisateur).toContain("Date du jour : vendredi 1 janvier 2027");
    expect(args.systeme).not.toContain("Date de parution :");
    expect(args.systeme).not.toContain("Date du jour :");
    expect(args.systeme).not.toContain("2027");

    const sansLimite = simuler(base);
    await trierOffre({ ...avis, dateLimite: null }, fiche, sansLimite, { maintenant: new Date("2026-12-01T10:00:00Z") });
    expect((sansLimite.mock.calls[0][0] as Parameters<AppelIa>[0]).utilisateur).toContain(
      "Date limite de réponse : non précisée",
    );
  });

  it("prend la date du jour par défaut", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-27T09:00:00Z"), toFake: ["Date"] });
    try {
      const appel = simuler(base);
      await trierOffre(avis, fiche, appel);
      expect((appel.mock.calls[0][0] as Parameters<AppelIa>[0]).utilisateur).toContain(
        "Date du jour : vendredi 27 novembre 2026",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("met l'avis dans le message utilisateur et la fiche dans le système", async () => {
    const appel = simuler(base);
    await trierOffre(avis, fiche, appel);
    expect(appel).toHaveBeenCalledTimes(1);
    const args = appel.mock.calls[0][0] as Parameters<AppelIa>[0];
    expect(args.systeme).toContain(assemblerFiche(fiche));
    expect(args.systeme).not.toContain(avis.texte);
    expect(args.utilisateur).toContain(avis.texte);
    expect(args.utilisateur).toContain("Région Bretagne");
    expect(args.utilisateur).not.toContain(fiche.socle);
    expect(args.maxTokens).toBe(4000);

    // Même fiche, autre avis : système identique (mise en cache).
    const appel2 = simuler(base);
    await trierOffre({ ...avis, idweb: "26-000002", texte: "Autre avis" }, fiche, appel2, {
      maintenant: new Date("2027-01-05T08:00:00Z"),
    });
    expect((appel2.mock.calls[0][0] as Parameters<AppelIa>[0]).systeme).toBe(args.systeme);
  });

  it("laisse remonter ErreurIa refus / api / sans_cle", async () => {
    for (const motif of ["refus", "api", "sans_cle"] as const) {
      const erreur = new ErreurIa(`échec ${motif}`, motif);
      const appel = vi.fn(async () => {
        throw erreur;
      }) as unknown as AppelIa;
      await expect(trierOffre(avis, fiche, appel)).rejects.toBe(erreur);
    }
  });
});
