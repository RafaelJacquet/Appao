// Garde des Server Actions des pages d'offres : un visiteur ou un lecteur ne provoque aucune écriture.
// La vraie garde (`exigerRole`) est exercée ; seuls la session Supabase, `redirect` et les écritures sont simulés.
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ utilisateur: null as null | { id: string; role: string } }));

vi.mock("@/lib/supabase/serveur", () => ({
  clientServeur: async () => ({
    auth: {
      getUser: async () => ({ data: { user: session.utilisateur ? { id: session.utilisateur.id } : null }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: session.utilisateur
              ? { id: session.utilisateur.id, email: "x@appao.test", nom: "X", role: session.utilisateur.role, actif: true }
              : null,
            error: null,
          }),
        }),
      }),
    }),
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ecritures = vi.hoisted(() => ({
  creerDepot: vi.fn(),
  clientAdmin: vi.fn(),
  desactiverRegle: vi.fn(async () => true),
  textesDesRegles: vi.fn(async () => []),
  creerAppelIa: vi.fn(),
}));
vi.mock("@/lib/circuit/depot-supabase", () => ({ creerDepotSupabase: ecritures.creerDepot }));
vi.mock("@/lib/supabase/admin", () => ({ clientAdmin: ecritures.clientAdmin }));
vi.mock("@/lib/admin/regles", () => ({
  desactiverRegle: ecritures.desactiverRegle,
  textesDesRegles: ecritures.textesDesRegles,
}));
vi.mock("@/lib/ia/client", async (original) => ({
  ...(await original<typeof import("@/lib/ia/client")>()),
  creerAppelIa: ecritures.creerAppelIa,
}));

const { actionGo, actionNoGo } = await import("@/app/(app)/a-decider/actions");
const { actionAnnulerGo } = await import("@/app/(app)/retenues/actions");
const { actionDesactiverRegle, actionReprendre } = await import("@/app/(app)/ecartees/actions");
const { executer, idNumeriqueValide, messageRepriseAdministrateur } = await import("./actions-communes");

const ACTIONS_DE_DECISION: [string, () => Promise<unknown>][] = [
  ["GO", () => actionGo("26-115788")],
  ["NO-GO", () => actionNoGo("26-115788", "Une phrase de justification suffisante.")],
  ["Annuler le GO", () => actionAnnulerGo("26-115788")],
  ["Reprendre", () => actionReprendre("26-115788")],
];

function aucuneEcriture() {
  expect(ecritures.creerDepot).not.toHaveBeenCalled();
  expect(ecritures.clientAdmin).not.toHaveBeenCalled();
  expect(ecritures.desactiverRegle).not.toHaveBeenCalled();
  expect(ecritures.creerAppelIa).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  session.utilisateur = null;
});

describe("actions refusées à un visiteur sans session", () => {
  it.each([...ACTIONS_DE_DECISION, ["Désactiver la règle", () => actionDesactiverRegle(3)]] as const)(
    "%s renvoie vers la connexion sans rien écrire",
    async (_nom, action) => {
      await expect(action()).rejects.toThrow("REDIRECT /connexion");
      aucuneEcriture();
    },
  );
});

describe("actions refusées à un lecteur", () => {
  it.each([...ACTIONS_DE_DECISION, ["Désactiver la règle", () => actionDesactiverRegle(3)]] as const)(
    "%s renvoie vers « À décider » sans rien écrire",
    async (_nom, action) => {
      session.utilisateur = { id: "u-lecteur", role: "lecteur" };
      await expect(action()).rejects.toThrow("REDIRECT /a-decider");
      aucuneEcriture();
    },
  );
});

describe("désactivation d'une règle", () => {
  it("est refusée au validateur", async () => {
    session.utilisateur = { id: "u-validateur", role: "validateur" };
    await expect(actionDesactiverRegle(3)).rejects.toThrow("REDIRECT /a-decider");
    aucuneEcriture();
  });

  it("refuse un identifiant qui n'est pas un entier positif, sans écrire", async () => {
    session.utilisateur = { id: "u-admin", role: "administrateur" };
    for (const id of [0, -2, 1.5, Number.NaN, "3" as unknown as number]) {
      expect(await actionDesactiverRegle(id)).toEqual({ ok: false, message: "Numéro de règle invalide." });
    }
    aucuneEcriture();
  });

  it("désactive la règle pour l'administrateur", async () => {
    session.utilisateur = { id: "u-admin", role: "administrateur" };
    expect(await actionDesactiverRegle(7)).toEqual({ ok: true, message: "Règle n° 7 désactivée : elle ne sert plus au tri." });
    expect(ecritures.desactiverRegle).toHaveBeenCalledWith(undefined, 7);
  });
});

describe("validateur", () => {
  it("peut décider : le GO passe par le dépôt", async () => {
    session.utilisateur = { id: "u-validateur", role: "validateur" };
    ecritures.creerDepot.mockReturnValue({ deciderSiADecider: async () => true });
    expect(await actionGo("26-115788")).toEqual({ ok: true, message: "GO enregistré : l'offre est dans « Retenues »." });
    expect(ecritures.creerDepot).toHaveBeenCalledTimes(1);
  });

  it("refuse un numéro d'avis douteux sans toucher au dépôt", async () => {
    session.utilisateur = { id: "u-validateur", role: "validateur" };
    expect(await actionGo("26-1 or 1=1")).toEqual({ ok: false, message: "Numéro d'avis invalide." });
    expect(ecritures.creerDepot).not.toHaveBeenCalled();
  });
});

describe("executer : panne imprévue", () => {
  const FIXE = { ok: false, message: "L'action n'a pas abouti. Réessayez dans un instant." };

  it("journalise la panne côté serveur et renvoie un message fixe, sans détail technique", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const panne = new Error("connect ECONNREFUSED 127.0.0.1:54321 (PGRST301)");
    const r = await executer("GO", "26-115788", async () => {
      throw panne;
    });
    expect(r).toEqual(FIXE);
    expect(JSON.stringify(r)).not.toContain("ECONNREFUSED");
    expect(journal).toHaveBeenCalledWith("GO sur l'offre 26-115788 : échec imprévu.", panne);
    journal.mockRestore();
  });

  it("vaut aussi pour une action réelle dont le dépôt tombe en panne", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    session.utilisateur = { id: "u-validateur", role: "validateur" };
    ecritures.creerDepot.mockReturnValue({
      deciderSiADecider: async () => {
        throw new Error("Écriture impossible : décider (08006 : connexion perdue).");
      },
    });
    expect(await actionGo("26-115788")).toEqual(FIXE);
    expect(journal).toHaveBeenCalledTimes(1);
    journal.mockRestore();
  });

  it("ne renvoie au navigateur que `ok` et `message` quand l'action aboutit", async () => {
    const r = await executer("GO", "26-115788", async () => ({ ok: true, message: "Fait.", secret: "x" }) as never);
    expect(r).toEqual({ ok: true, message: "Fait." });
  });
});

describe("messageRepriseAdministrateur", () => {
  it("remplace « L'administrateur verra… » par une invitation à désactiver la règle", () => {
    const circuit = "Offre reprise : elle revient dans « À décider ». L'administrateur verra que la règle n° 4 est contestée.";
    expect(messageRepriseAdministrateur(circuit, [4])).toBe(
      "Offre reprise : elle revient dans « À décider ». La règle n° 4 est marquée contestée : vous pouvez la désactiver dès maintenant.",
    );
  });

  it("accorde le message au pluriel", () => {
    const circuit = "Offre reprise : elle revient dans « À décider ». L'administrateur verra que les règles n° 4, 9 sont contestées.";
    expect(messageRepriseAdministrateur(circuit, [4, 9])).toBe(
      "Offre reprise : elle revient dans « À décider ». Les règles n° 4, 9 sont marquées contestées : vous pouvez les désactiver dès maintenant.",
    );
  });
});

describe("idNumeriqueValide", () => {
  it("n'accepte que les entiers positifs", () => {
    expect(idNumeriqueValide(12)).toBe(12);
    expect(idNumeriqueValide(0)).toBeNull();
    expect(idNumeriqueValide("12")).toBeNull();
    expect(idNumeriqueValide(2 ** 60)).toBeNull();
  });
});
