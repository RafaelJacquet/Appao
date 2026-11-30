#!/usr/bin/env node
// Jeu de démonstration d'offres FICTIVES pour regarder les pages d'offres : 8 offres à décider,
// 3 retenues, 6 écartées et une règle apprise. Rejouable : remplace ses propres lignes.
// À ne pas lancer sur une base utilisée pour de vrai : ces offres se mêleraient aux vraies.
//
//   node scripts/semer-offres.mjs
//
// Les dates limites sont calculées à partir de maintenant. Lit `.env.local` ; n'affiche aucun secret.

import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(fileURLToPath(new URL("../.env.local", import.meta.url)));
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function verifier(action, r) {
  if (r.error) {
    console.error(`Erreur : ${action} (${r.error.message}).`);
    process.exit(1);
  }
  return r.data;
}

const JOUR = 86_400_000;
/** Date limite à J+n, 12h00 heure de Paris en hiver (11h00 UTC). */
const dans = (n) => {
  const d = new Date(Date.now() + n * JOUR);
  d.setUTCHours(11, 0, 0, 0);
  return d.toISOString();
};
const ilYa = (n, heure = 9) => {
  const d = new Date(Date.now() - n * JOUR);
  d.setUTCHours(heure, 15, 0, 0);
  return d.toISOString();
};

const profils = verifier("lire les comptes", await db.from("profils").select("id, email"));
const admin = profils.find((p) => p.email === "admin@appao.test");
if (!admin) {
  console.error("Erreur : le compte admin@appao.test est introuvable.");
  process.exit(1);
}

const url = (idweb) => `https://www.boamp.fr/pages/avis/?q=idweb:${idweb}`;

function offre(o) {
  return {
    avis: { idweb: o.idweb, objet: o.objet, nomacheteur: o.client },
    texte_avis: `${o.objet}. ${o.resume ?? ""}`,
    url_avis: url(o.idweb),
    date_parution: ilYa(3).slice(0, 10),
    statut: "a_decider",
    modifiee: false,
    reprise: false,
    argumentaire: null,
    avis_ia_defavorable: null,
    decide_par: null,
    decide_le: null,
    ...o,
  };
}

const offres = [
  offre({
    idweb: "26-118204",
    objet: "Sensibilisation des agents au handicap et à l'accueil des publics en situation de handicap",
    client: "Région Occitanie",
    date_limite: dans(6),
    classement: "peut_faire",
    confiance: 92,
    resume:
      "La Région cherche un prestataire pour sensibiliser 1 200 agents au handicap, en sessions de demi-journée, avec des mises en situation. Lot unique, reconductible une fois.",
    infos_cles: { lieu: "Toulouse", modalite: "sur_place", dureeMarche: "12 mois, reconductible une fois", montantEstime: "85 000 € HT" },
    mots_trouves: ["handicap", "sensibilisation", "formation"],
  }),
  offre({
    idweb: "26-118377",
    objet: "Diagnostic de qualité de vie et des conditions de travail (QVCT) et plan d'actions",
    client: "CHU de Nantes",
    date_limite: dans(19),
    classement: "peut_faire",
    confiance: 88,
    modifiee: true,
    resume:
      "Diagnostic QVCT sur trois pôles de soins, par entretiens et questionnaire, puis co-construction d'un plan d'actions avec les représentants du personnel. Le rectificatif repousse la date limite et ajoute un pôle.",
    infos_cles: { lieu: "Nantes", modalite: "mixte", dureeMarche: "8 mois", montantEstime: "60 000 € HT" },
    mots_trouves: ["QVCT", "qualité de vie au travail", "risques psychosociaux"],
  }),
  offre({
    idweb: "26-118952",
    objet: "Formation des managers à la diversité et à la prévention des discriminations",
    client: "Ville de Lyon",
    date_limite: dans(23),
    classement: "peut_faire",
    confiance: 81,
    resume:
      "Parcours de formation de 2 jours pour 150 managers, centré sur les biais, le recrutement sans discrimination et la gestion des situations délicates. Classes virtuelles de 12 personnes.",
    infos_cles: { lieu: null, modalite: "a_distance", dureeMarche: "24 mois", montantEstime: null },
    mots_trouves: ["diversité", "discrimination", "management inclusif"],
  }),
  offre({
    idweb: "26-119033",
    objet: "Audit d'accessibilité numérique des sites et applications de l'université",
    client: "Université de Bordeaux",
    date_limite: dans(25),
    classement: "peut_apprendre",
    confiance: 64,
    resume:
      "Audit RGAA de 14 sites et de deux applications mobiles, avec un schéma pluriannuel de mise en accessibilité et la formation des équipes éditoriales.",
    argumentaire:
      "Le volet formation et le schéma pluriannuel sont dans le métier de FrenchFlair ; l'audit RGAA lui-même demanderait un partenaire technique. Une occasion d'apprendre l'accessibilité numérique, demandée de plus en plus souvent avec le handicap.",
    infos_cles: { lieu: null, modalite: "a_distance", dureeMarche: "12 mois", montantEstime: "40 000 € HT" },
    mots_trouves: ["accessibilité", "handicap"],
  }),
  offre({
    idweb: "26-119410",
    objet: "Accompagnement à la rédaction du rapport de durabilité (CSRD)",
    client: "Grand Port Maritime du Havre",
    date_limite: dans(2),
    classement: "peut_apprendre",
    confiance: 52,
    resume:
      "Assistance à la double matérialité, à la collecte des indicateurs ESRS et à la rédaction du premier rapport de durabilité, avec un transfert de compétences vers l'équipe RSE.",
    argumentaire:
      "La double matérialité et le volet social (ESRS S1) rejoignent les missions de FrenchFlair ; la partie environnementale chiffrée serait nouvelle.",
    avis_ia_defavorable:
      "Le cahier des charges demande une habilitation de commissaire aux comptes pour l'attestation, que FrenchFlair n'a pas.",
    infos_cles: { lieu: "Le Havre", modalite: "mixte", dureeMarche: "18 mois", montantEstime: "120 000 € HT" },
    mots_trouves: ["RSE", "CSRD", "rapport de durabilité"],
  }),
  offre({
    idweb: "26-117865",
    objet: "Prévention des violences sexistes et sexuelles au travail : formation et dispositif de signalement",
    client: "Métropole Européenne de Lille",
    date_limite: null,
    classement: "peut_faire",
    confiance: 85,
    reprise: true,
    resume:
      "Formation des encadrants et des référents, audit du dispositif de signalement et rédaction d'une procédure. Accord-cadre à bons de commande, sans date limite indiquée dans l'avis.",
    infos_cles: { lieu: "Lille", modalite: "sur_place", dureeMarche: "Accord-cadre de 4 ans", montantEstime: null },
    mots_trouves: ["violences sexistes", "égalité", "formation"],
  }),
  offre({
    idweb: "26-119587",
    objet: "Bilan carbone et feuille de route de décarbonation des services",
    client: "Communauté d'agglomération du Pays Basque",
    date_limite: dans(1),
    classement: "peut_apprendre",
    confiance: 70,
    resume:
      "Bilan des émissions de gaz à effet de serre (scopes 1 à 3) et feuille de route de réduction, avec ateliers de mobilisation des agents.",
    argumentaire:
      "Les ateliers de mobilisation sont dans le métier de FrenchFlair ; le bilan carbone se ferait avec un bureau d'études partenaire.",
    infos_cles: { lieu: "Bayonne", modalite: "mixte", dureeMarche: "10 mois", montantEstime: "55 000 € HT" },
    mots_trouves: ["transition écologique", "bilan carbone"],
  }),
  offre({
    idweb: "26-119702",
    objet: "Égalité professionnelle femmes-hommes : analyse de l'index et plan d'action",
    client: "Département de la Gironde",
    date_limite: dans(40),
    classement: "peut_faire",
    confiance: 77,
    resume: "Analyse des écarts de rémunération et de promotion, plan d'action triennal et formation du comité de direction.",
    infos_cles: { lieu: "Bordeaux", modalite: "non_precise", dureeMarche: "3 ans", montantEstime: "45 000 € HT" },
    mots_trouves: ["égalité professionnelle", "index égalité"],
  }),
  // Retenues
  offre({
    idweb: "26-116420",
    objet: "Animation de la semaine européenne pour l'emploi des personnes handicapées",
    client: "Ville de Montpellier",
    date_limite: dans(12),
    classement: "peut_faire",
    confiance: 94,
    statut: "retenue",
    decide_par: admin.id,
    decide_le: ilYa(2, 14),
    resume: "Conception et animation d'ateliers et d'une conférence pendant la SEEPH, pour 3 000 agents.",
    infos_cles: { lieu: "Montpellier", modalite: "sur_place", dureeMarche: "3 mois", montantEstime: "25 000 € HT" },
    mots_trouves: ["handicap", "SEEPH"],
  }),
  offre({
    idweb: "26-116893",
    objet: "Formation des jurys de recrutement à la non-discrimination",
    client: "Centre de gestion de la fonction publique territoriale du Nord",
    date_limite: dans(5),
    classement: "peut_faire",
    confiance: 90,
    statut: "retenue",
    decide_par: admin.id,
    decide_le: ilYa(1, 10),
    resume: "Sessions d'une journée pour les membres de jurys de concours, avec cas pratiques.",
    infos_cles: { lieu: "Lille", modalite: "mixte", dureeMarche: "2 ans", montantEstime: null },
    mots_trouves: ["discrimination", "recrutement"],
  }),
  offre({
    idweb: "26-117102",
    objet: "Démarche de labellisation Diversité et Égalité professionnelle",
    client: "Caisse d'allocations familiales de la Gironde",
    date_limite: dans(30),
    classement: "peut_apprendre",
    confiance: 66,
    statut: "retenue",
    decide_par: admin.id,
    decide_le: ilYa(4, 16),
    resume:
      "Accompagnement vers les labels Diversité et Égalité de l'AFNOR : diagnostic, plan d'action, préparation de l'audit.",
    argumentaire: "FrenchFlair connaît les deux thèmes ; la préparation d'un audit AFNOR serait nouvelle.",
    infos_cles: { lieu: "Bordeaux", modalite: "mixte", dureeMarche: "12 mois", montantEstime: "35 000 € HT" },
    mots_trouves: ["diversité", "égalité professionnelle", "label"],
  }),
];

const ecarts = [
  {
    idweb: "26-115230",
    motif: "ia",
    client: "Commune de Saint-Malo",
    raison: "Fourniture de mobilier de bureau : marché de biens, hors du conseil et de la formation.",
    confiance: 91,
    ecarte_le: ilYa(1, 6),
  },
  {
    idweb: "26-115412",
    motif: "ia",
    client: "Office public de l'habitat de Rennes",
    raison: "Travaux de rénovation énergétique de logements : travaux du bâtiment.",
    confiance: 96,
    ecarte_le: ilYa(2, 18),
  },
  {
    idweb: "26-115788",
    motif: "ia",
    client: "Ville de Grenoble",
    raison: "Coaching individuel des élus : accompagnement personnel, sans volet RSE apparent.",
    confiance: 45,
    ecarte_le: ilYa(3, 6),
  },
  {
    idweb: "26-115901",
    motif: "ia",
    client: "Ministère de l'Intérieur",
    raison: "Traduction de documents administratifs en douze langues.",
    confiance: 88,
    ecarte_le: ilYa(5, 18),
  },
  {
    idweb: "26-114650",
    motif: "no_go",
    client: "Conseil départemental du Var",
    raison: "Mission de six mois à temps plein sur place à Toulon, nous n'avons personne à détacher.",
    confiance: null,
    decide_par: admin.id,
    ecarte_le: ilYa(4, 15),
  },
  {
    idweb: "26-113977",
    motif: "date_depassee",
    client: "CCI Normandie",
    raison: "Date limite dépassée",
    confiance: null,
    ecarte_le: ilYa(6, 6),
  },
];

const idwebs = [...offres.map((o) => o.idweb), ...ecarts.map((e) => e.idweb)];
verifier("retirer les anciennes offres", await db.from("offres").delete().in("idweb", idwebs));
verifier("retirer les anciens écarts", await db.from("offres_ecartees").delete().in("idweb", idwebs));
// Règles semées, ou apprises en essayant un NO-GO sur une offre semée.
verifier("retirer les anciennes règles", await db.from("regles_apprises").delete().in("origine_idweb", [...idwebs, "26-114012"]));

const regle = verifier(
  "créer la règle",
  await db
    .from("regles_apprises")
    .insert({
      texte: "Écarter les marchés de fourniture de biens ou de matériel : FrenchFlair vend du conseil et de la formation.",
      origine_idweb: "26-114012",
      origine_client: "Commune de Vannes",
      origine_phrase: "C'est de l'achat de matériel, ce n'est pas notre métier.",
      cree_par: admin.id,
    })
    .select("id")
    .single(),
);
ecarts[0].regle_id = regle.id;

verifier("enregistrer les offres", await db.from("offres").insert(offres));
verifier(
  "enregistrer les écarts",
  await db.from("offres_ecartees").insert(ecarts.map((e) => ({ decide_par: null, regle_id: null, ...e }))),
);

const nbADecider = offres.filter((o) => o.statut === "a_decider").length;
const nbRetenues = offres.filter((o) => o.statut === "retenue").length;
console.log(`Semé : ${nbADecider} à décider, ${nbRetenues} retenues, ${ecarts.length} écartées, 1 règle (n° ${regle.id}).`);
