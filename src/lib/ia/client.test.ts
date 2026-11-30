import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { creerAppelIa, ErreurIa } from "./client";

// Configuration simulée : modifiable test par test.
const etat = vi.hoisted(() => ({ cleIa: "cle-de-test" as string | null, modeleIa: "modele-de-test" }));
vi.mock("@/lib/config", () => ({ config: etat }));

const schema = z.object({ classement: z.enum(["oui", "non"]), confiance: z.number() });
const demande = { systeme: "Consignes et fiche", utilisateur: "Texte de l'avis", schema, maxTokens: 4000 };

type Parametres = Record<string, unknown> & { output_config: { format: { parse: (t: string) => unknown } } };

/** Simule `client.beta.messages.parse` : lit le texte donné avec le format reçu, comme le fait le SDK. */
function simulerReponse(texte: string, stop_reason = "end_turn") {
  return vi.spyOn(Anthropic.Beta.Messages.prototype, "parse").mockImplementation((async (params: Parametres) => ({
    model: "modele-de-test",
    stop_reason,
    stop_details: stop_reason === "refusal" ? { type: "refusal", category: "cyber", explanation: null } : null,
    usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    content: [],
    parsed_output: params.output_config.format.parse(texte),
  })) as never);
}

function simulerException(erreur: unknown) {
  return vi.spyOn(Anthropic.Beta.Messages.prototype, "parse").mockImplementation((async () => {
    throw erreur;
  }) as never);
}

async function erreurDe(promesse: Promise<unknown>): Promise<ErreurIa> {
  const e = await promesse.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ErreurIa);
  return e as ErreurIa;
}

beforeEach(() => {
  etat.cleIa = "cle-de-test";
  etat.modeleIa = "modele-de-test";
});
afterEach(() => vi.restoreAllMocks());

describe("creerAppelIa", () => {
  it("renvoie la sortie lue et envoie les paramètres attendus", async () => {
    const espion = simulerReponse('{"classement":"oui","confiance":80}');
    const surReponse = vi.fn();
    await expect(creerAppelIa({ surReponse })(demande)).resolves.toEqual({ classement: "oui", confiance: 80 });
    expect(surReponse).toHaveBeenCalledWith(expect.objectContaining({ modele: "modele-de-test" }));

    const params = espion.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(params).toMatchObject({
      model: "modele-de-test",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema" } },
      system: [{ type: "text", text: "Consignes et fiche", cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: "Texte de l'avis" }],
    });
    expect(params).not.toHaveProperty("thinking");
    expect(params).not.toHaveProperty("temperature");
    expect(params).not.toHaveProperty("tool_choice");
  });

  it("crée le client avec un délai de 120 secondes par appel et 2 nouvelles tentatives", async () => {
    let client: Anthropic | null = null;
    vi.spyOn(Anthropic.Beta.Messages.prototype, "parse").mockImplementation((async function (this: { _client: Anthropic }) {
      client = this._client;
      return { model: "m", stop_reason: "end_turn", stop_details: null, usage: {}, content: [], parsed_output: { classement: "oui", confiance: 1 } };
    }) as never);
    await creerAppelIa()(demande);
    expect(client).not.toBeNull();
    expect({ timeout: client!.timeout, maxRetries: client!.maxRetries }).toEqual({ timeout: 120_000, maxRetries: 2 });
  });

  it("lit le modèle dans la configuration", async () => {
    etat.modeleIa = "autre-modele";
    const espion = simulerReponse('{"classement":"non","confiance":10}');
    await creerAppelIa()(demande);
    expect(espion.mock.calls[0][0]).toMatchObject({ model: "autre-modele" });
  });

  it("lève sans_cle sans clé configurée", () => {
    etat.cleIa = null;
    expect(() => creerAppelIa()).toThrow(ErreurIa);
    try {
      creerAppelIa();
    } catch (e) {
      expect((e as ErreurIa).motif).toBe("sans_cle");
    }
  });

  it("transforme stop_reason refusal en motif refus, avant toute lecture du contenu", async () => {
    simulerReponse('{"classement":', "refusal");
    const e = await erreurDe(creerAppelIa()(demande));
    expect(e.motif).toBe("refus");
    expect(e.message).toContain("cyber");
  });

  it("transforme une sortie non conforme en sortie_invalide avec le détail de validation", async () => {
    simulerReponse('{"classement":"peut-être","confiance":"haute"}');
    const e = await erreurDe(creerAppelIa()(demande));
    expect(e.motif).toBe("sortie_invalide");
    expect(e.message).toContain("classement");
    expect(e.message).toContain("confiance");
    expect(e.message).not.toContain("peut-être");
  });

  it("transforme un JSON tronqué en sortie_invalide", async () => {
    simulerReponse('{"classement":"oui","conf', "max_tokens");
    const e = await erreurDe(creerAppelIa()(demande));
    expect(e.motif).toBe("sortie_invalide");
    expect(e.message).toContain("max_tokens");
    expect(e.message).toContain("JSON illisible");
  });

  it("transforme une Anthropic.APIError en motif api", async () => {
    simulerException(new Anthropic.InternalServerError(529, undefined, "surcharge", new Headers()));
    const e = await erreurDe(creerAppelIa()(demande));
    expect(e.motif).toBe("api");
    expect(e.message).toContain("529");
  });

  it("transforme toute autre exception en motif api", async () => {
    simulerException(new TypeError("fetch failed"));
    const e = await erreurDe(creerAppelIa()(demande));
    expect(e.motif).toBe("api");
    expect(e.message).toContain("fetch failed");
  });

  it("transmet la consommation d'un appel refusé avant de lever : il est facturé", async () => {
    simulerReponse('{"classement":', "refusal");
    const surReponse = vi.fn();
    const e = await erreurDe(creerAppelIa({ surReponse })(demande));
    expect(e.motif).toBe("refus");
    expect(surReponse).toHaveBeenCalledTimes(1);
    expect(surReponse).toHaveBeenCalledWith({ modele: "modele-de-test", usage: expect.objectContaining({ input_tokens: 10, output_tokens: 5 }) });
  });

  it("transmet la consommation d'une sortie invalide avant de lever", async () => {
    simulerReponse('{"classement":"oui","conf', "max_tokens");
    const surReponse = vi.fn();
    expect((await erreurDe(creerAppelIa({ surReponse })(demande))).motif).toBe("sortie_invalide");
    expect(surReponse).toHaveBeenCalledTimes(1);
  });

  it("ne transmet rien quand l'API n'a pas répondu (réseau, 5xx)", async () => {
    const surReponse = vi.fn();
    simulerException(new Anthropic.InternalServerError(529, undefined, "surcharge", new Headers()));
    await erreurDe(creerAppelIa({ surReponse })(demande));
    vi.restoreAllMocks();
    simulerException(new TypeError("fetch failed"));
    await erreurDe(creerAppelIa({ surReponse })(demande));
    expect(surReponse).not.toHaveBeenCalled();
  });

  it("ne transmet rien d'une réponse sans consommation", async () => {
    vi.spyOn(Anthropic.Beta.Messages.prototype, "parse").mockImplementation((async () => ({
      model: "m",
      stop_reason: "refusal",
      stop_details: null,
      content: [],
      parsed_output: null,
    })) as never);
    const surReponse = vi.fn();
    await erreurDe(creerAppelIa({ surReponse })(demande));
    expect(surReponse).not.toHaveBeenCalled();
  });
});
