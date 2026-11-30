// Garde des Server Actions de l'administration : un visiteur, un lecteur ou un validateur ne provoque aucune écriture.
// La vraie garde (`exigerRole`) est exercée ; seuls la session Supabase, `redirect`, `after` et les écritures sont simulés.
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

const ecritures = vi.hoisted(() => ({ clientAdmin: vi.fn(), creerDepot: vi.fn(), after: vi.fn(), creerAppelIa: vi.fn() }));
vi.mock("next/server", () => ({ after: ecritures.after }));
vi.mock("@/lib/supabase/admin", () => ({ clientAdmin: ecritures.clientAdmin }));
vi.mock("@/lib/circuit/depot-supabase", () => ({ creerDepotSupabase: ecritures.creerDepot }));
vi.mock("@/lib/ia/client", async (original) => ({
  ...(await original<typeof import("@/lib/ia/client")>()),
  creerAppelIa: ecritures.creerAppelIa,
}));

const { actionLancerCollecte } = await import("@/app/(app)/admin/collecte/actions");
const { actionAjouterMots, actionBasculerMot, actionSupprimerMot } = await import("@/app/(app)/admin/mots-cles/actions");
const { actionEnregistrerSocle, actionModifierRegle, actionBasculerRegle, actionSupprimerRegle } = await import(
  "@/app/(app)/admin/fiche-contexte/actions"
);
const { actionCreerCompte, actionChangerRole, actionBasculerCompte } = await import("@/app/(app)/admin/comptes/actions");
const { actionVider } = await import("@/app/(app)/admin/vider/actions");

const UUID = "0b9f2d4e-1c3a-4b5d-8e6f-7a8b9c0d1e2f";

const ACTIONS: [string, () => Promise<unknown>][] = [
  ["Lancer une collecte", () => actionLancerCollecte()],
  ["Ajouter des mots", () => actionAjouterMots("handicap")],
  ["Basculer un mot", () => actionBasculerMot(3)],
  ["Supprimer un mot", () => actionSupprimerMot(3)],
  ["Enregistrer le socle", () => actionEnregistrerSocle("Socle")],
  ["Modifier une règle", () => actionModifierRegle(3, "Texte")],
  ["Basculer une règle", () => actionBasculerRegle(3)],
  ["Supprimer une règle", () => actionSupprimerRegle(3)],
  ["Créer un compte", () => actionCreerCompte({ email: "a@appao.test", nom: "A", role: "lecteur", motDePasse: "mot-de-passe-long" })],
  ["Changer un rôle", () => actionChangerRole(UUID, "administrateur")],
  ["Basculer un compte", () => actionBasculerCompte(UUID)],
  ["Vider les offres", () => actionVider("RÉINITIALISER")],
];

function aucuneEcriture() {
  expect(ecritures.clientAdmin).not.toHaveBeenCalled();
  expect(ecritures.creerDepot).not.toHaveBeenCalled();
  expect(ecritures.after).not.toHaveBeenCalled();
  expect(ecritures.creerAppelIa).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  session.utilisateur = null;
});

describe("actions d'administration", () => {
  it.each(ACTIONS)("%s : un visiteur sans session est renvoyé vers la connexion, sans rien écrire", async (_nom, action) => {
    await expect(action()).rejects.toThrow("REDIRECT /connexion");
    aucuneEcriture();
  });

  it.each(ACTIONS)("%s : un lecteur est renvoyé vers « À décider », sans rien écrire", async (_nom, action) => {
    session.utilisateur = { id: "u-lecteur", role: "lecteur" };
    await expect(action()).rejects.toThrow("REDIRECT /a-decider");
    aucuneEcriture();
  });

  it.each(ACTIONS)("%s : un validateur est renvoyé vers « À décider », sans rien écrire", async (_nom, action) => {
    session.utilisateur = { id: "u-validateur", role: "validateur" };
    await expect(action()).rejects.toThrow("REDIRECT /a-decider");
    aucuneEcriture();
  });

  it("refusent un identifiant douteux sans toucher à la base", async () => {
    session.utilisateur = { id: "u-admin", role: "administrateur" };
    expect(await actionBasculerMot(-1)).toEqual({ ok: false, message: "Numéro de mot invalide." });
    expect(await actionSupprimerRegle(1.5)).toEqual({ ok: false, message: "Numéro de règle invalide." });
    expect(await actionBasculerCompte("1 or 1=1")).toEqual({ ok: false, message: "Compte invalide." });
    expect(await actionChangerRole("", "lecteur")).toEqual({ ok: false, message: "Compte invalide." });
    aucuneEcriture();
  });
});
