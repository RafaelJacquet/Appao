import { afterEach, describe, expect, it, vi } from "vitest";
import { config, lireConfig } from "./config";

const base = {
  NEXT_PUBLIC_SUPABASE_URL: "http://x",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "p",
  SUPABASE_SERVICE_ROLE_KEY: "s",
};

describe("lireConfig", () => {
  it("applique les valeurs par défaut", () => {
    const c = lireConfig(base);
    expect(c.modeleIa).toBe("claude-opus-5-5");
    expect(c.seuilConfiance).toBe(60);
    expect(c.cleIa).toBeNull();
    expect(c.planificateurActif).toBe(true);
    expect(c.dureeMaxCollecteMin).toBe(60);
  });
  it("lit la durée maximale d'une collecte, en minutes, et refuse une valeur invalide", () => {
    expect(lireConfig({ ...base, APPAO_DUREE_MAX_COLLECTE_MIN: "15" }).dureeMaxCollecteMin).toBe(15);
    expect(lireConfig({ ...base, APPAO_DUREE_MAX_COLLECTE_MIN: " " }).dureeMaxCollecteMin).toBe(60);
    for (const v of ["0", "-5", "abc", "2.5"]) {
      expect(() => lireConfig({ ...base, APPAO_DUREE_MAX_COLLECTE_MIN: v })).toThrow(/APPAO_DUREE_MAX_COLLECTE_MIN/);
    }
  });
  it("refuse une configuration Supabase incomplète en nommant la variable", () => {
    expect(() => lireConfig({})).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });
  it("lit APPAO_PLANIFICATEUR=0 comme inactif et une clé IA vide comme absente", () => {
    const c = lireConfig({ ...base, APPAO_PLANIFICATEUR: "0", ANTHROPIC_API_KEY: "  " });
    expect(c.planificateurActif).toBe(false);
    expect(c.cleIa).toBeNull();
  });
  it("lit APPAO_PLANIFICATEUR=false ou non comme inactif, et 1 comme actif", () => {
    expect(lireConfig({ ...base, APPAO_PLANIFICATEUR: "false" }).planificateurActif).toBe(false);
    expect(lireConfig({ ...base, APPAO_PLANIFICATEUR: "non" }).planificateurActif).toBe(false);
    expect(lireConfig({ ...base, APPAO_PLANIFICATEUR: "1" }).planificateurActif).toBe(true);
  });
  it("surcharge le modèle IA et la clé IA", () => {
    const c = lireConfig({ ...base, APPAO_MODELE_IA: "claude-autre", ANTHROPIC_API_KEY: " k " });
    expect(c.modeleIa).toBe("claude-autre");
    expect(c.cleIa).toBe("k");
  });
  it("accepte un seuil de confiance valide, y compris les bornes", () => {
    expect(lireConfig({ ...base, APPAO_SEUIL_CONFIANCE: "75" }).seuilConfiance).toBe(75);
    expect(lireConfig({ ...base, APPAO_SEUIL_CONFIANCE: "0" }).seuilConfiance).toBe(0);
    expect(lireConfig({ ...base, APPAO_SEUIL_CONFIANCE: "100" }).seuilConfiance).toBe(100);
  });
  it("refuse un seuil non numérique ou hors 0-100 en nommant la variable", () => {
    for (const v of ["abc", "-1", "101"]) {
      expect(() => lireConfig({ ...base, APPAO_SEUIL_CONFIANCE: v })).toThrow(/APPAO_SEUIL_CONFIANCE/);
    }
  });
  it("traite une variable Supabase faite d'espaces comme absente", () => {
    expect(() => lireConfig({ ...base, SUPABASE_SERVICE_ROLE_KEY: "   " })).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });
  it("renvoie un objet figé", () => {
    expect(Object.isFrozen(lireConfig(base))).toBe(true);
  });
});

describe("config (Proxy paresseux)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("nomme la variable manquante à la première lecture, pas à l'import", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(() => config.supabaseUrl).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });
  it("lit process.env à l'accès, expose les propriétés et refuse toute modification", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://local");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "p");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "s");
    vi.stubEnv("APPAO_MODELE_IA", "claude-test");
    expect(config.supabaseUrl).toBe("http://local");
    expect(config.modeleIa).toBe("claude-test");
    expect("seuilConfiance" in config).toBe(true);
    expect(() => {
      (config as { modeleIa: string }).modeleIa = "autre";
    }).toThrow(TypeError);
    expect(() => {
      delete (config as Partial<typeof config>).modeleIa;
    }).toThrow(TypeError);
    expect(Reflect.defineProperty(config, "x", { value: 1 })).toBe(false);
    expect(config.modeleIa).toBe("claude-test");
  });
});
