import { describe, expect, it, vi } from "vitest";
import {
  ErreurBoamp,
  ErreurTropDAvis,
  recupererAvisDepuis,
  recupererAvisParIdweb,
  recupererDerniersAvis,
} from "./client";

function enregistrement(i: number) {
  return {
    idweb: `26-${100000 + i}`,
    objet: `Avis ${i}`,
    nature: "APPEL_OFFRE",
    dateparution: "2026-11-27",
    donnees: null,
  };
}

function reponse(corps: unknown, statut = 200) {
  const texte = typeof corps === "string" ? corps : JSON.stringify(corps);
  return new Response(texte, { status: statut });
}

/** Simule l'API : sert `total` avis, en respectant limit et offset. */
function fetchPagine(total: number) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = new URL(String(url));
    const limit = Number(u.searchParams.get("limit"));
    const offset = Number(u.searchParams.get("offset") ?? 0);
    const n = Math.max(0, Math.min(limit, total - offset));
    return reponse({
      total_count: total,
      results: Array.from({ length: n }, (_, k) => enregistrement(offset + k)),
    });
  });
}

function parametres(f: ReturnType<typeof fetchPagine>, appel: number) {
  return new URL(String(f.mock.calls[appel][0])).searchParams;
}

describe("recupererDerniersAvis", () => {
  it("demande 300 avis en 3 appels de 100 avec offset 0, 100, 200", async () => {
    const f = fetchPagine(1000);
    const avis = await recupererDerniersAvis(300, { fetch: f as unknown as typeof fetch });
    expect(avis).toHaveLength(300);
    expect(f).toHaveBeenCalledTimes(3);
    expect([0, 1, 2].map((i) => parametres(f, i).get("offset"))).toEqual(["0", "100", "200"]);
    expect([0, 1, 2].map((i) => parametres(f, i).get("limit"))).toEqual(["100", "100", "100"]);
    const p = parametres(f, 0);
    expect(p.get("order_by")).toBe("dateparution desc, idweb desc");
    expect(p.get("where")).toBe('nature in ("APPEL_OFFRE","RECTIFICATIF")');
    expect(String(f.mock.calls[0][0])).toContain(
      "https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records",
    );
  });

  it("limite la dernière page au reste demandé", async () => {
    const f = fetchPagine(1000);
    const avis = await recupererDerniersAvis(150, { fetch: f as unknown as typeof fetch });
    expect(avis).toHaveLength(150);
    expect(parametres(f, 1).get("limit")).toBe("50");
  });

  it("s'arrête dès qu'une page est incomplète", async () => {
    const f = fetchPagine(130);
    const avis = await recupererDerniersAvis(500, { fetch: f as unknown as typeof fetch });
    expect(avis).toHaveLength(130);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("ne fait aucun appel pour 0 avis", async () => {
    const f = fetchPagine(10);
    expect(await recupererDerniersAvis(0, { fetch: f as unknown as typeof fetch })).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("pagination robuste", () => {
  it("dédoublonne par idweb quand une publication décale les pages", async () => {
    const pages = [
      Array.from({ length: 100 }, (_, i) => enregistrement(i)),
      // la page 2 rejoue le dernier avis de la page 1 (décalage d'une publication)
      Array.from({ length: 100 }, (_, i) => enregistrement(99 + i)),
      [enregistrement(199)],
    ];
    let n = 0;
    const f = vi.fn(async () => reponse({ results: pages[n++] }));
    const avis = await recupererAvisDepuis("2026-11-20", { fetch: f as unknown as typeof fetch });
    const ids = avis.map((a) => a.idweb);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(200);
  });

  it("ne lève pas d'erreur quand exactement 10 000 avis existent", async () => {
    const f = fetchPagine(10_000);
    const avis = await recupererAvisDepuis("2026-01-01", { fetch: f as unknown as typeof fetch });
    expect(avis).toHaveLength(10_000);
    expect(f).toHaveBeenCalledTimes(100);
  });

  it("lève ErreurTropDAvis au-delà de 10 000 avis, dès la première page", async () => {
    const f = fetchPagine(10_050);
    const p = recupererAvisDepuis("2026-01-01", { fetch: f as unknown as typeof fetch });
    await expect(p).rejects.toThrow(/BOAMP/);
    await expect(p).rejects.toBeInstanceOf(ErreurTropDAvis);
    await expect(p).rejects.toBeInstanceOf(ErreurBoamp);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("lève ErreurTropDAvis à 10 000 avis lus quand le total n'est pas annoncé", async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = new URL(String(url));
      const offset = Number(u.searchParams.get("offset"));
      const limit = Number(u.searchParams.get("limit"));
      return reponse({ results: Array.from({ length: limit }, (_, k) => enregistrement(offset + k)) });
    });
    await expect(recupererAvisDepuis("2026-01-01", { fetch: f as unknown as typeof fetch })).rejects.toBeInstanceOf(ErreurTropDAvis);
    expect(f).toHaveBeenCalledTimes(100);
  });
});

describe("recupererAvisDepuis", () => {
  it("pagine jusqu'à épuisement et formate la date en date'…'", async () => {
    const f = fetchPagine(230);
    const avis = await recupererAvisDepuis("2026-11-20", { fetch: f as unknown as typeof fetch });
    expect(avis).toHaveLength(230);
    expect(f).toHaveBeenCalledTimes(3);
    expect(parametres(f, 0).get("where")).toBe(
      "dateparution >= date'2026-11-20' and nature in (\"APPEL_OFFRE\",\"RECTIFICATIF\")",
    );
    expect(parametres(f, 2).get("offset")).toBe("200");
  });

  it("refuse une date mal formée sans appeler l'API", async () => {
    const f = fetchPagine(1);
    await expect(
      recupererAvisDepuis("2026-11-20' or 1=1", { fetch: f as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(ErreurBoamp);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("erreurs", () => {
  it("lève ErreurBoamp lisible sur un 500", async () => {
    const f = vi.fn(async () => reponse("boum", 500));
    const p = recupererDerniersAvis(10, { fetch: f as unknown as typeof fetch });
    await expect(p).rejects.toBeInstanceOf(ErreurBoamp);
    // Message fixe pour l'utilisateur ; le code HTTP reste dans le détail, pour les journaux.
    await expect(p).rejects.toMatchObject({ message: "L'API BOAMP a répondu par une erreur. Réessayez plus tard.", detail: "HTTP 500" });
  });

  it("lève ErreurBoamp sur délai dépassé", async () => {
    const f = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, rejeter) => {
          init?.signal?.addEventListener("abort", () => rejeter(init.signal!.reason));
        }),
    );
    const p = recupererDerniersAvis(10, { fetch: f as unknown as typeof fetch, delaiMs: 20 });
    await expect(p).rejects.toBeInstanceOf(ErreurBoamp);
    await expect(p).rejects.toThrow("n'a pas répondu");
  });

  it("lève ErreurBoamp sur une erreur réseau", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(
      recupererDerniersAvis(10, { fetch: f as unknown as typeof fetch }),
    ).rejects.toThrow(/BOAMP/);
  });

  it("lève ErreurBoamp sur un corps qui n'est pas du JSON", async () => {
    const f = vi.fn(async () => reponse("<html>maintenance</html>"));
    const p = recupererDerniersAvis(10, { fetch: f as unknown as typeof fetch });
    await expect(p).rejects.toBeInstanceOf(ErreurBoamp);
    await expect(p).rejects.toThrow(/BOAMP/);
  });

  it("lève ErreurBoamp sur un JSON sans results", async () => {
    const f = vi.fn(async () => reponse({ error_code: "x" }));
    await expect(
      recupererDerniersAvis(10, { fetch: f as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(ErreurBoamp);
  });
});

describe("recupererAvisParIdweb", () => {
  it("renvoie null si aucun résultat", async () => {
    const f = vi.fn(async () => reponse({ total_count: 0, results: [] }));
    expect(await recupererAvisParIdweb("26-1", { fetch: f as unknown as typeof fetch })).toBeNull();
  });

  it("renvoie l'avis trouvé et filtre par idweb", async () => {
    const f = vi.fn(async (...args: [string]) => {
      void args;
      return reponse({ total_count: 1, results: [enregistrement(114493 - 100000)] });
    });
    const a = await recupererAvisParIdweb("26-114493", { fetch: f as unknown as typeof fetch });
    expect(a?.idweb).toBe("26-114493");
    expect(new URL(String(f.mock.calls[0][0])).searchParams.get("where")).toBe('idweb="26-114493"');
  });

  it("refuse un idweb mal formé", async () => {
    const f = vi.fn();
    await expect(
      recupererAvisParIdweb('x" or 1=1', { fetch: f as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(ErreurBoamp);
    expect(f).not.toHaveBeenCalled();
  });
});
