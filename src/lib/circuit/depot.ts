/** Accès aux données du circuit : le seul point de contact entre la logique et la base. */
import type { FicheContexte } from "@/lib/ia/fiche-contexte";
import type { BilanCollecte, Ecart, EcartLu, Offre } from "./types";

/**
 * Verrou de collecte : une seule collecte « en_cours » à la fois. Il est périmé après 30 minutes
 * SANS ACTIVITÉ : chaque collecte porte une date de dernière activité (colonne à ajouter par la
 * Tâche 9, par exemple `derniere_activite timestamptz`), posée à l'ouverture et rafraîchie par
 * `majProgression`, qui sert de battement de vie.
 */
export interface Depot {
  /** Ouvre une collecte « en_cours » (début = dernière activité = maintenant) ; null si une collecte est déjà en cours. */
  ouvrirCollecte(d: { declencheur: "auto" | "manuel"; lancePar: string | null }): Promise<number | null>;
  /**
   * Ferme la collecte : « terminee », ou « echouee » si `erreur` est donnée. `avertissement` : remarque de fin
   * d'une collecte réussie (clé d'API absente…), conservée pour l'écran « Collecte ».
   * Ne fait rien si la collecte n'est plus « en_cours » (verrou déjà libéré comme périmé).
   */
  fermerCollecte(id: number, bilan: BilanCollecte, erreur?: string, avertissement?: string): Promise<void>;
  /** Enregistre le bilan et rafraîchit la date de dernière activité (sans effet si la collecte n'est plus « en_cours »). */
  majProgression(id: number, bilan: BilanCollecte): Promise<void>;
  /** Passe en « echouee » les collectes en cours dont la dernière activité est antérieure à `avant` ; renvoie leur nombre. */
  libererVerrousPerimes(avant: Date): Promise<number>;
  /**
   * Jour de début ("AAAA-MM-JJ", heure de Paris) de la dernière collecte AUTOMATIQUE terminée, ou null.
   * Une collecte manuelle (les 300 derniers avis) ne compte pas : elle ne rattrape pas les jours manqués.
   */
  dateDerniereCollecteReussie(): Promise<string | null>;
  /** Numéros présents dans `offres` ou `offres_ecartees`. */
  idwebConnus(idwebs: string[]): Promise<Set<string>>;
  motsClesActifs(): Promise<string[]>;
  /** Socle + règles actives + 30 dernières décisions (GO et NO-GO), les plus récentes d'abord. */
  lireFiche(): Promise<FicheContexte>;
  lireOffre(idweb: string): Promise<Offre | null>;
  lireEcart(idweb: string): Promise<EcartLu | null>;
  /** Insertion ou remplacement complet. */
  enregistrerOffre(o: Offre): Promise<void>;
  /**
   * Met à jour le contenu d'une offre seulement si elle existe encore avec le statut attendu ;
   * ne modifie jamais `statut`, `decidePar` ni `decideLe` (ignorés s'ils figurent dans `maj`).
   * Renvoie false si l'offre a disparu ou changé de statut.
   */
  majContenuSiStatut(idweb: string, statutAttendu: Offre["statut"], maj: Partial<Offre>): Promise<boolean>;
  /** Insère l'écart ET supprime l'offre du même idweb, atomiquement (numéro encore inconnu ou décision humaine). */
  ecarter(e: Ecart): Promise<void>;
  /**
   * Comme `ecarter`, mais seulement si l'offre du même idweb existe encore avec le statut attendu,
   * dans la même transaction. Renvoie false sinon (rien n'est écrit).
   */
  ecarterSiStatut(e: Ecart, statutAttendu: Offre["statut"]): Promise<boolean>;
  offresEnAttenteDeTri(): Promise<Offre[]>;
  /** Offres « a_decider » dont la date limite est antérieure à `maintenant` (sans date : jamais). */
  offresADeciderExpirees(maintenant: Date): Promise<Offre[]>;

  // Utilisées par les décisions (Tâche 8).
  /** Applique `maj` si l'offre est encore « a_decider » ; false sinon. */
  deciderSiADecider(idweb: string, maj: Partial<Offre>): Promise<boolean>;
  /** Remet en « a_decider » une offre « retenue » (efface décidePar et décideLe) ; false sinon. */
  annulerGoSiRetenue(idweb: string): Promise<boolean>;
  /**
   * Reprise d'une offre écartée, en une seule opération atomique (transaction ou fonction SQL).
   * Agit seulement si l'écart présent pour `o.idweb` est exactement `ecartLu` : mêmes `motif`, `client`,
   * `raison`, `regleId`, `confiance`, `decidePar` ET même horodatage `ecarteLe` (c'est l'horodatage qui
   * distingue un écart ré-écrit entre-temps, par exemple un NO-GO posé après une autre reprise), et
   * si aucune offre de ce numéro n'existe.
   * La comparaison traite deux valeurs nulles comme égales (en SQL : `IS NOT DISTINCT FROM`, jamais `=`,
   * car les écarts réels ont souvent `client`, `decidePar`, `regleId` ou `confiance` nuls).
   * `ecarteLe` est une valeur opaque : `lireEcart` la renvoie telle que le dépôt la stocke, et
   * `reprendreEcart` la compare telle quelle, sans la faire passer par `Date` (une conversion tronquerait
   * les microsecondes de Postgres et ferait échouer toutes les comparaisons). Alors, dans la même opération :
   *  - supprime l'écart et insère `o` telle quelle ;
   *  - marque contestées (sans les désactiver) la règle `regleId` de l'écart si elle existe encore, et,
   *    pour un écart `no_go`, toute règle dont `origineIdweb` est `o.idweb` ;
   *  - renvoie l'écart supprimé et les ids des règles marquées (croissants, sans doublon).
   * Sinon renvoie null et n'écrit rien. Deux reprises simultanées : une seule réussit.
   * Le choix des motifs admis (`ia`, `no_go`) revient à l'appelant.
   */
  reprendreEcart(o: Offre, ecartLu: EcartLu): Promise<{ ecart: EcartLu; reglesContestees: number[] } | null>;
  /** Crée une règle active et non contestée ; renvoie son id. */
  creerRegle(r: {
    texte: string;
    origineIdweb: string;
    origineClient: string | null;
    originePhrase: string;
    creePar: string;
  }): Promise<number>;
}
