/**
 * Dépôt Supabase : implémentation réelle de `Depot` sur la base Postgres.
 * Toute opération qui doit être atomique tient en une seule requête conditionnelle
 * (`update … where idweb = … and statut = …`) ou en une fonction SQL (migration `…100200_fonctions_depot.sql`).
 */
import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { DecisionRecente, FicheContexte } from "@/lib/ia/fiche-contexte";
import { clientAdmin } from "@/lib/supabase/admin";
import type { Depot } from "./depot";
import type { BilanCollecte, Ecart, EcartLu, Offre } from "./types";

const NB_DECISIONS = 30;
/** Plafond de lignes renvoyées par l'API (`max_rows`) : les listes sont lues par pages. */
const TAILLE_PAGE = 1000;
const jourParis = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

type Ligne = Record<string, unknown>;

/** Colonne de `offres` pour chaque champ d'`Offre`. */
const COLONNES: Record<keyof Offre, string> = {
  idweb: "idweb",
  objet: "objet",
  client: "client",
  dateParution: "date_parution",
  dateLimite: "date_limite",
  urlAvis: "url_avis",
  avis: "avis",
  texteAvis: "texte_avis",
  motsTrouves: "mots_trouves",
  statut: "statut",
  classement: "classement",
  resume: "resume",
  infosCles: "infos_cles",
  argumentaire: "argumentaire",
  confiance: "confiance",
  avisIaDefavorable: "avis_ia_defavorable",
  modifiee: "modifiee",
  reprise: "reprise",
  decidePar: "decide_par",
  decideLe: "decide_le",
};

function echec(action: string, e: PostgrestError): Error {
  return new Error(`Dépôt Supabase : ${action} impossible (${e.code ?? "?"} : ${e.message}).`);
}

function verifier<T>(action: string, r: { data: T; error: PostgrestError | null }): T {
  if (r.error) throw echec(action, r.error);
  return r.data;
}

/** Pour `.single()` : la ligne, présente dès qu'il n'y a pas d'erreur. */
function verifierLigne<T>(action: string, r: { data: T | null; error: PostgrestError | null }): T {
  const ligne = verifier(action, r);
  if (ligne === null) throw new Error(`Dépôt Supabase : ${action} impossible (aucune ligne).`);
  return ligne;
}

/** Champs présents de `o`, en colonnes. `dateParution` vide devient null (colonne `date`). */
function versLigne(o: Partial<Offre>): Ligne {
  const ligne: Ligne = {};
  for (const champ of Object.keys(COLONNES) as (keyof Offre)[]) {
    if (o[champ] === undefined) continue;
    ligne[COLONNES[champ]] = champ === "dateParution" && o[champ] === "" ? null : o[champ];
  }
  return ligne;
}

/** Horodatage en ISO normalisé (la base renvoie « +00:00 » et des microsecondes). */
function iso(x: unknown): string | null {
  return x === null || x === undefined ? null : new Date(x as string).toISOString();
}

function versOffre(l: Ligne): Offre {
  return {
    idweb: l.idweb as string,
    objet: l.objet as string,
    client: (l.client as string | null) ?? null,
    dateParution: (l.date_parution as string | null) ?? "",
    dateLimite: iso(l.date_limite),
    urlAvis: (l.url_avis as string | null) ?? "",
    avis: l.avis as Offre["avis"],
    texteAvis: l.texte_avis as string,
    motsTrouves: (l.mots_trouves as string[] | null) ?? [],
    statut: l.statut as Offre["statut"],
    classement: (l.classement as Offre["classement"]) ?? null,
    resume: (l.resume as string | null) ?? null,
    infosCles: (l.infos_cles as Offre["infosCles"]) ?? null,
    argumentaire: (l.argumentaire as string | null) ?? null,
    confiance: (l.confiance as number | null) ?? null,
    avisIaDefavorable: (l.avis_ia_defavorable as string | null) ?? null,
    modifiee: l.modifiee as boolean,
    reprise: l.reprise as boolean,
    decidePar: (l.decide_par as string | null) ?? null,
    decideLe: iso(l.decide_le),
  };
}

/** Écart tel que la base le renvoie ; `ecarteLe` reste la chaîne de Postgres (valeur opaque). */
function versEcart(l: Ligne): EcartLu {
  return {
    idweb: l.idweb as string,
    motif: l.motif as Ecart["motif"],
    client: (l.client as string | null) ?? null,
    raison: (l.raison as string | null) ?? null,
    regleId: (l.regle_id as number | null) ?? null,
    confiance: (l.confiance as number | null) ?? null,
    decidePar: (l.decide_par as string | null) ?? null,
    ecarteLe: l.ecarte_le as string,
  };
}

function versBilan(b: BilanCollecte): Ligne {
  return {
    nb_recus: b.nbRecus,
    nb_nouveaux: b.nbNouveaux,
    nb_ecartes_mots: b.nbEcartesMots,
    nb_ecartes_ia: b.nbEcartesIa,
    nb_retenus: b.nbRetenus,
    nb_en_attente: b.nbEnAttente,
    nb_rectificatifs: b.nbRectificatifs,
    ia_appels: b.iaAppels,
    ia_jetons_entree: b.iaJetonsEntree,
    ia_jetons_sortie: b.iaJetonsSortie,
    ia_jetons_cache_lus: b.iaJetonsCacheLus,
    ia_jetons_cache_ecrits: b.iaJetonsCacheEcrits,
    cout_usd: b.coutUsd,
    cout_partiel: b.coutPartiel,
  };
}

function parametresEcart(e: Ecart): Ligne {
  return {
    p_idweb: e.idweb,
    p_motif: e.motif,
    p_client: e.client,
    p_raison: e.raison,
    p_regle_id: e.regleId,
    p_confiance: e.confiance,
    p_decide_par: e.decidePar,
  };
}

/** Sans `statut`, `decidePar`, `decideLe` ni `idweb` : ce qu'une mise à jour de contenu peut changer. */
function contenuSeul(maj: Partial<Offre>): Partial<Offre> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { statut, decidePar, decideLe, idweb, ...contenu } = maj;
  return contenu;
}

/** `maj_le` : horodatage posé à chaque écriture d'une offre (la table n'a pas de déclencheur). */
const horodatage = () => new Date().toISOString();

export function creerDepotSupabase(client: SupabaseClient = clientAdmin()): Depot {
  const db = client;

  /** Lit toutes les lignes d'une requête ordonnée, page par page. */
  async function toutLire(action: string, page: (de: number, a: number) => PromiseLike<{ data: Ligne[] | null; error: PostgrestError | null }>) {
    const lignes: Ligne[] = [];
    for (let de = 0; ; de += TAILLE_PAGE) {
      const morceau = verifier(action, await page(de, de + TAILLE_PAGE - 1)) ?? [];
      lignes.push(...morceau);
      if (morceau.length < TAILLE_PAGE) return lignes;
    }
  }

  /** `update` conditionnel : true si une ligne a été modifiée. */
  async function majOffreSi(action: string, idweb: string, statut: Offre["statut"], ligne: Ligne): Promise<boolean> {
    const r = await db
      .from("offres")
      .update({ ...ligne, maj_le: horodatage() })
      .eq("idweb", idweb)
      .eq("statut", statut)
      .select("idweb");
    return (verifier(action, r) ?? []).length > 0;
  }

  async function ecarterOffre(e: Ecart, statutAttendu: Offre["statut"] | null): Promise<boolean> {
    const r = await db.rpc("ecarter_offre", { ...parametresEcart(e), p_statut_attendu: statutAttendu });
    return verifier("écarter l'offre", r) === true;
  }

  return {
    async ouvrirCollecte({ declencheur, lancePar }) {
      // L'index unique « une seule collecte en cours » fait le verrou : pas de lecture préalable.
      const r = await db.from("collectes").insert({ declencheur, lance_par: lancePar }).select("id").single();
      if (r.error?.code === "23505") return null;
      return Number(verifierLigne("ouvrir la collecte", r).id);
    },

    async fermerCollecte(id, bilan, erreur, avertissement) {
      verifier(
        "fermer la collecte",
        await db.rpc("fermer_collecte", { p_id: id, p_bilan: versBilan(bilan), p_erreur: erreur ?? null, p_avertissement: avertissement ?? null }),
      );
    },

    async majProgression(id, bilan) {
      verifier("enregistrer la progression", await db.rpc("maj_progression_collecte", { p_id: id, p_bilan: versBilan(bilan) }));
    },

    async libererVerrousPerimes(avant) {
      return Number(verifier("libérer les verrous", await db.rpc("liberer_verrous_perimes", { p_avant: avant.toISOString() })));
    },

    async dateDerniereCollecteReussie() {
      const r = await db
        .from("collectes")
        .select("debut")
        .eq("statut", "terminee")
        .eq("declencheur", "auto")
        .order("debut", { ascending: false })
        .limit(1)
        .maybeSingle();
      const c = verifier("lire la dernière collecte", r);
      return c ? jourParis.format(new Date(c.debut as string)) : null;
    },

    async idwebConnus(idwebs) {
      if (idwebs.length === 0) return new Set();
      const r = await db.rpc("idweb_connus", { p_idwebs: idwebs });
      return new Set(verifier("lire les numéros connus", r) as string[]);
    },

    async motsClesActifs() {
      const lignes = await toutLire("lire les mots-clés", (de, a) =>
        db.from("mots_cles").select("mot").eq("actif", true).order("id").range(de, a),
      );
      return lignes.map((l) => l.mot as string);
    },

    async lireFiche(): Promise<FicheContexte> {
      const [socle, regles, decisions] = await Promise.all([
        db.from("fiche_socle").select("contenu").eq("id", 1).single(),
        toutLire("lire les règles", (de, a) =>
          db.from("regles_apprises").select("id, texte, origine_idweb").eq("active", true).order("id").range(de, a),
        ),
        db.rpc("decisions_recentes", { p_limite: NB_DECISIONS }),
      ]);
      return {
        socle: verifierLigne("lire la fiche socle", socle).contenu as string,
        regles: regles.map((l) => ({ id: Number(l.id), texte: l.texte as string, origineIdweb: (l.origine_idweb as string | null) ?? null })),
        decisions: verifier("lire les décisions récentes", decisions) as DecisionRecente[],
      };
    },

    async lireOffre(idweb) {
      const l = verifier("lire l'offre", await db.from("offres").select("*").eq("idweb", idweb).maybeSingle());
      return l ? versOffre(l) : null;
    },

    async lireEcart(idweb) {
      const l = verifier("lire l'écart", await db.from("offres_ecartees").select("*").eq("idweb", idweb).maybeSingle());
      return l ? versEcart(l) : null;
    },

    async enregistrerOffre(o) {
      const r = await db.from("offres").upsert({ ...versLigne(o), maj_le: horodatage() }, { onConflict: "idweb" });
      verifier("enregistrer l'offre", r);
    },

    async majContenuSiStatut(idweb, statutAttendu, maj) {
      return majOffreSi("mettre à jour l'offre", idweb, statutAttendu, versLigne(contenuSeul(maj)));
    },

    async ecarter(e) {
      await ecarterOffre(e, null);
    },

    async ecarterSiStatut(e, statutAttendu) {
      return ecarterOffre(e, statutAttendu);
    },

    async offresEnAttenteDeTri() {
      const lignes = await toutLire("lire les offres en attente", (de, a) =>
        db
          .from("offres")
          .select("*")
          .eq("statut", "en_attente_tri")
          .order("date_parution", { ascending: true, nullsFirst: true })
          .order("idweb")
          .range(de, a),
      );
      return lignes.map(versOffre);
    },

    async offresADeciderExpirees(maintenant) {
      const lignes = await toutLire("lire les offres expirées", (de, a) =>
        db
          .from("offres")
          .select("*")
          .eq("statut", "a_decider")
          .lt("date_limite", maintenant.toISOString())
          .order("idweb")
          .range(de, a),
      );
      return lignes.map(versOffre);
    },

    async deciderSiADecider(idweb, maj) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { idweb: _ignore, ...champs } = maj;
      return majOffreSi("décider l'offre", idweb, "a_decider", versLigne(champs));
    },

    async annulerGoSiRetenue(idweb) {
      return majOffreSi("annuler le GO", idweb, "retenue", { statut: "a_decider", decide_par: null, decide_le: null });
    },

    async reprendreEcart(o, ecartLu) {
      if (ecartLu.idweb !== o.idweb) return null;
      const r = await db.rpc("reprendre_ecart", {
        p_offre: versLigne(o),
        p_motif: ecartLu.motif,
        p_client: ecartLu.client,
        p_raison: ecartLu.raison,
        p_regle_id: ecartLu.regleId,
        p_confiance: ecartLu.confiance,
        p_decide_par: ecartLu.decidePar,
        // Valeur opaque, transmise telle que lue : Postgres la compare à la microseconde.
        p_ecarte_le: ecartLu.ecarteLe,
      });
      const resultat = verifier("reprendre l'écart", r) as { ecart: Ligne; regles: number[] } | null;
      if (!resultat) return null;
      return { ecart: versEcart(resultat.ecart), reglesContestees: resultat.regles.map(Number) };
    },

    async creerRegle(r) {
      const res = await db
        .from("regles_apprises")
        .insert({
          texte: r.texte,
          origine_idweb: r.origineIdweb,
          origine_client: r.origineClient,
          origine_phrase: r.originePhrase,
          cree_par: r.creePar,
        })
        .select("id")
        .single();
      return Number(verifierLigne("créer la règle", res).id);
    },
  };
}
