/** Dépôt en mémoire : même contrat que la base, pour les tests du circuit et des décisions. */
import type { DecisionRecente, FicheContexte } from "@/lib/ia/fiche-contexte";
import type { Depot } from "./depot";
import type { BilanCollecte, Ecart, EcartLu, Offre } from "./types";

export type CollecteMemoire = {
  id: number;
  declencheur: "auto" | "manuel";
  lancePar: string | null;
  debut: string; // ISO
  fin: string | null; // ISO
  derniereActivite: string; // ISO : ouverture, puis chaque majProgression
  statut: "en_cours" | "terminee" | "echouee";
  bilan: BilanCollecte;
  erreur: string | null;
  /** Remarque de fin (colonne `avertissement`) ; absente tant que la collecte n'est pas fermée. */
  avertissement?: string | null;
};

/** Écart tel que stocké : la base y ajoute `ecarte_le`. */
export type EcartMemoire = EcartLu;

export type RegleMemoire = {
  id: number;
  texte: string;
  active: boolean;
  contestee: boolean;
  origineIdweb: string | null;
  origineClient: string | null;
  originePhrase: string | null;
  creePar: string | null;
  creeLe: string; // ISO
};

export type EtatMemoire = {
  offres: Map<string, Offre>;
  ecarts: Map<string, EcartMemoire>;
  collectes: CollecteMemoire[];
  motsCles: { mot: string; actif: boolean }[];
  socle: string;
  regles: RegleMemoire[];
};

const NB_DECISIONS = 30;
const jourParis = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

/** Bilan d'une collecte qui vient d'ouvrir, comme les valeurs par défaut de la table (coût nul = non mesuré). */
const BILAN_VIDE: BilanCollecte = {
  nbRecus: 0,
  nbNouveaux: 0,
  nbEcartesMots: 0,
  nbEcartesIa: 0,
  nbRetenus: 0,
  nbEnAttente: 0,
  nbRectificatifs: 0,
  iaAppels: 0,
  iaJetonsEntree: 0,
  iaJetonsSortie: 0,
  iaJetonsCacheLus: 0,
  iaJetonsCacheEcrits: 0,
  coutUsd: null,
  coutPartiel: false,
};

/** Comme la colonne `cout_usd numeric(10,4)` : arrondi à 4 décimales, pour que les deux dépôts restent équivalents. */
function commeEnBase(b: BilanCollecte): BilanCollecte {
  return { ...b, coutUsd: b.coutUsd === null ? null : Math.round(b.coutUsd * 10_000) / 10_000 };
}

const copie = <T>(x: T): T => structuredClone(x);

/** Écart tel que la base le renvoie (colonnes de la table, horodatage compris). */
function versLu(e: EcartMemoire): EcartLu {
  const { idweb, motif, client, raison, regleId, confiance, decidePar, ecarteLe } = e;
  return { idweb, motif, client, raison, regleId, confiance, decidePar, ecarteLe };
}

/** Même écart, horodatage compris : sert à vérifier qu'il n'a pas été ré-écrit depuis sa lecture. */
function memeEcart(a: EcartLu, b: EcartLu): boolean {
  return (
    a.idweb === b.idweb &&
    a.motif === b.motif &&
    a.client === b.client &&
    a.raison === b.raison &&
    a.regleId === b.regleId &&
    a.confiance === b.confiance &&
    a.decidePar === b.decidePar &&
    a.ecarteLe === b.ecarteLe
  );
}

/** Ordre stable : date la plus récente d'abord, puis numéro décroissant. */
function plusRecentDabord(a: { date: string; idweb: string }, b: { date: string; idweb: string }): number {
  const ecart = Date.parse(b.date) - Date.parse(a.date);
  return ecart !== 0 ? ecart : b.idweb.localeCompare(a.idweb);
}

/** `maintenant` : horloge du dépôt (dates de collecte, d'écart, de règle). */
export function creerDepotMemoire(
  initial: Partial<EtatMemoire> = {},
  maintenant: () => Date = () => new Date(),
): Depot & { etat: EtatMemoire } {
  const etat: EtatMemoire = {
    offres: new Map(initial.offres),
    ecarts: new Map(initial.ecarts),
    collectes: [...(initial.collectes ?? [])],
    motsCles: [...(initial.motsCles ?? [])],
    socle: initial.socle ?? "Socle de test.",
    regles: (initial.regles ?? []).map(copie),
  };

  const iso = () => maintenant().toISOString();
  const prochainId = (ids: number[]) => ids.reduce((max, id) => Math.max(max, id), 0) + 1;
  const collecte = (id: number) => {
    const c = etat.collectes.find((x) => x.id === id);
    if (!c) throw new Error(`Collecte ${id} introuvable.`);
    return c;
  };

  async function ecarter(e: Ecart): Promise<void> {
    // Mêmes garde-fous que la base : clé primaire et conservation minimale.
    if (etat.ecarts.has(e.idweb)) throw new Error(`L'offre ${e.idweb} est déjà écartée.`);
    if (e.motif === "mots_cles" && (e.client !== null || e.raison !== null || e.regleId !== null)) {
      throw new Error("Une offre écartée par mots-clés ne garde que son numéro.");
    }
    etat.ecarts.set(e.idweb, { ...copie(e), ecarteLe: iso() });
    etat.offres.delete(e.idweb);
  }

  return {
    etat,

    async ouvrirCollecte({ declencheur, lancePar }) {
      if (etat.collectes.some((c) => c.statut === "en_cours")) return null;
      const id = prochainId(etat.collectes.map((c) => c.id));
      const debut = iso();
      etat.collectes.push({
        id,
        declencheur,
        lancePar,
        debut,
        fin: null,
        derniereActivite: debut,
        statut: "en_cours",
        bilan: { ...BILAN_VIDE },
        erreur: null,
      });
      return id;
    },

    async fermerCollecte(id, bilan, erreur, avertissement) {
      const c = collecte(id);
      if (c.statut !== "en_cours") return;
      c.bilan = commeEnBase(bilan);
      c.fin = iso();
      c.statut = erreur === undefined ? "terminee" : "echouee";
      c.erreur = erreur ?? null;
      c.avertissement = avertissement ?? null;
    },

    async majProgression(id, bilan) {
      const c = collecte(id);
      if (c.statut !== "en_cours") return;
      c.bilan = commeEnBase(bilan);
      c.derniereActivite = iso();
    },

    async libererVerrousPerimes(avant) {
      let n = 0;
      for (const c of etat.collectes) {
        if (c.statut === "en_cours" && Date.parse(c.derniereActivite) < avant.getTime()) {
          c.statut = "echouee";
          c.fin = iso();
          c.erreur = "Collecte interrompue : verrou libéré après 30 minutes sans activité.";
          n++;
        }
      }
      return n;
    },

    async dateDerniereCollecteReussie() {
      const terminees = etat.collectes.filter((c) => c.statut === "terminee" && c.declencheur === "auto");
      if (terminees.length === 0) return null;
      const derniere = terminees.reduce((a, b) => (Date.parse(b.debut) > Date.parse(a.debut) ? b : a));
      return jourParis.format(new Date(derniere.debut));
    },

    async idwebConnus(idwebs) {
      return new Set(idwebs.filter((id) => etat.offres.has(id) || etat.ecarts.has(id)));
    },

    async motsClesActifs() {
      return etat.motsCles.filter((m) => m.actif).map((m) => m.mot);
    },

    async lireFiche(): Promise<FicheContexte> {
      const go = [...etat.offres.values()]
        .filter((o) => o.statut === "retenue" && o.decideLe !== null && o.classement !== null)
        .map((o) => ({
          date: o.decideLe!,
          idweb: o.idweb,
          decision: { sens: "go", idweb: o.idweb, objet: o.objet, client: o.client, classement: o.classement! } as DecisionRecente,
        }));
      const noGo = [...etat.ecarts.values()]
        .filter((e) => e.motif === "no_go")
        .map((e) => ({
          date: e.ecarteLe,
          idweb: e.idweb,
          decision: { sens: "no_go", idweb: e.idweb, client: e.client, raison: e.raison ?? "" } as DecisionRecente,
        }));
      return {
        socle: etat.socle,
        regles: etat.regles
          .filter((r) => r.active)
          .sort((a, b) => a.id - b.id)
          .map((r) => ({ id: r.id, texte: r.texte, origineIdweb: r.origineIdweb })),
        decisions: [...go, ...noGo]
          .sort(plusRecentDabord)
          .slice(0, NB_DECISIONS)
          .map((x) => x.decision),
      };
    },

    async lireOffre(idweb) {
      const o = etat.offres.get(idweb);
      return o ? copie(o) : null;
    },

    async lireEcart(idweb) {
      const e = etat.ecarts.get(idweb);
      return e ? versLu(copie(e)) : null;
    },

    async enregistrerOffre(o) {
      etat.offres.set(o.idweb, copie(o));
    },

    async majContenuSiStatut(idweb, statutAttendu, maj) {
      const o = etat.offres.get(idweb);
      if (!o || o.statut !== statutAttendu) return false;
      const contenu = copie(maj);
      delete contenu.statut;
      delete contenu.decidePar;
      delete contenu.decideLe;
      delete contenu.idweb;
      etat.offres.set(idweb, { ...o, ...contenu });
      return true;
    },

    ecarter,

    async ecarterSiStatut(e, statutAttendu) {
      if (etat.offres.get(e.idweb)?.statut !== statutAttendu) return false;
      await ecarter(e);
      return true;
    },

    async offresEnAttenteDeTri() {
      return [...etat.offres.values()]
        .filter((o) => o.statut === "en_attente_tri")
        .sort((a, b) => a.dateParution.localeCompare(b.dateParution) || a.idweb.localeCompare(b.idweb))
        .map(copie);
    },

    async offresADeciderExpirees(maintenant) {
      return [...etat.offres.values()]
        .filter((o) => o.statut === "a_decider" && o.dateLimite !== null && Date.parse(o.dateLimite) < maintenant.getTime())
        .map(copie);
    },

    async deciderSiADecider(idweb, maj) {
      const o = etat.offres.get(idweb);
      if (!o || o.statut !== "a_decider") return false;
      etat.offres.set(idweb, { ...o, ...copie(maj), idweb });
      return true;
    },

    async annulerGoSiRetenue(idweb) {
      const o = etat.offres.get(idweb);
      if (!o || o.statut !== "retenue") return false;
      etat.offres.set(idweb, { ...o, statut: "a_decider", decidePar: null, decideLe: null });
      return true;
    },

    async reprendreEcart(o, ecartLu) {
      // Sans `await` entre la vérification et les écritures : atomique pour la boucle d'événements.
      const e = etat.ecarts.get(o.idweb);
      if (!e || !memeEcart(versLu(e), ecartLu) || etat.offres.has(o.idweb)) return null;
      const contestees = etat.regles
        .filter((r) => r.id === e.regleId || (e.motif === "no_go" && r.origineIdweb === o.idweb))
        .sort((a, b) => a.id - b.id);
      etat.ecarts.delete(o.idweb);
      etat.offres.set(o.idweb, copie(o));
      for (const r of contestees) r.contestee = true;
      return { ecart: versLu(copie(e)), reglesContestees: contestees.map((r) => r.id) };
    },

    async creerRegle(r) {
      const id = prochainId(etat.regles.map((x) => x.id));
      etat.regles.push({ id, ...r, active: true, contestee: false, creeLe: iso() });
      return id;
    },
  };
}
