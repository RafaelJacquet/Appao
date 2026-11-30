import { describe, expect, it } from "vitest";
import { dateCourte, delaiRestant, libelleClassement, libelleModalite, libelleMotif, urlBoamp } from "./format";

// 27 novembre 2026, 10h00 à Paris (UTC+1).
const MAINTENANT = new Date("2026-11-27T09:00:00Z");

describe("delaiRestant", () => {
  it("annonce « dans 6 jours », date proche, à J−6", () => {
    expect(delaiRestant("2026-12-03T11:00:00Z", MAINTENANT)).toEqual({ libelle: "dans 6 jours", proche: true, depasse: false });
  });

  it("n'est plus proche à J−7 exactement", () => {
    expect(delaiRestant("2026-12-04T09:00:00Z", MAINTENANT)).toEqual({ libelle: "dans 7 jours", proche: false, depasse: false });
  });

  it("annonce « demain » pour le jour suivant, à Paris", () => {
    // 28/11 à 00h30 à Paris, soit le 27/11 23h30 UTC.
    expect(delaiRestant("2026-11-27T23:30:00Z", MAINTENANT)).toEqual({ libelle: "demain", proche: true, depasse: false });
  });

  it("annonce « aujourd'hui » pour une échéance plus tard dans la journée", () => {
    expect(delaiRestant("2026-11-27T16:00:00Z", MAINTENANT)).toEqual({ libelle: "aujourd'hui", proche: true, depasse: false });
  });

  it("annonce « dépassée » dès que l'heure limite est passée, même le jour même", () => {
    expect(delaiRestant("2026-11-27T08:00:00Z", MAINTENANT)).toEqual({ libelle: "dépassée", proche: false, depasse: true });
    expect(delaiRestant("2026-11-20T12:00:00Z", MAINTENANT)).toEqual({ libelle: "dépassée", proche: false, depasse: true });
  });

  it("annonce « Non précisée » sans date limite", () => {
    expect(delaiRestant(null, MAINTENANT)).toEqual({ libelle: "Non précisée", proche: false, depasse: false });
  });
});

describe("dateCourte", () => {
  it("donne le jour et le mois abrégé, en heure de Paris", () => {
    expect(dateCourte("2026-12-03T11:00:00Z")).toBe("3 déc.");
  });

  it("prend le jour de Paris, pas celui d'UTC", () => {
    expect(dateCourte("2026-12-03T23:30:00Z")).toBe("4 déc.");
  });

  it("écrit mai et juin en entier", () => {
    expect(dateCourte("2027-05-12T10:00:00Z")).toBe("12 mai");
    expect(dateCourte("2027-06-01T10:00:00Z")).toBe("1 juin");
  });
});

describe("libellés", () => {
  it("nomme les classements", () => {
    expect(libelleClassement("peut_faire")).toBe("Peut faire");
    expect(libelleClassement("peut_apprendre")).toBe("Peut apprendre");
    expect(libelleClassement(null)).toBe("Non classée");
  });

  it("nomme les motifs d'écart", () => {
    expect(libelleMotif("ia")).toBe("Par l'IA");
    expect(libelleMotif("no_go")).toBe("NO-GO");
    expect(libelleMotif("date_depassee")).toBe("Date dépassée");
    expect(libelleMotif("mots_cles")).toBe("Par mots-clés");
    expect(libelleMotif("rectificatif_orphelin")).toBe("Rectificatif sans offre");
  });

  it("nomme les modalités", () => {
    expect(libelleModalite("sur_place")).toBe("sur place");
    expect(libelleModalite("a_distance")).toBe("à distance");
    expect(libelleModalite("mixte")).toBe("mixte");
    expect(libelleModalite("non_precise")).toBe("modalité non précisée");
  });
});

describe("urlBoamp", () => {
  it("construit le lien de l'avis sur le BOAMP à partir du numéro", () => {
    expect(urlBoamp("26-115788")).toBe("https://www.boamp.fr/pages/avis/?q=idweb:26-115788");
  });

  it("encode un numéro douteux : il ne peut ni changer de site ni ajouter de paramètre", () => {
    const url = urlBoamp('x"&y=1/../javascript:alert(1)#z');
    expect(url).toBe("https://www.boamp.fr/pages/avis/?q=idweb:x%22%26y%3D1%2F..%2Fjavascript%3Aalert(1)%23z");
    const lu = new URL(url);
    expect(lu.origin).toBe("https://www.boamp.fr");
    expect([...lu.searchParams.keys()]).toEqual(["q"]);
    expect(lu.hash).toBe("");
  });
});
