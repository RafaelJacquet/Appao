import type { Metadata } from "next";
import { EtatVide } from "@/components/EtatVide";
import { Filtres } from "@/components/Filtres";
import { LigneOffre } from "@/components/LigneOffre";
import { Tableau, type Colonne } from "@/components/Tableau";
import { ZoneAnnonce } from "@/components/ZoneAnnonce";
import { peutDecider } from "@/lib/auth/droits";
import { exigerUtilisateur } from "@/lib/auth/garde";
import type { ClassementOffre } from "@/lib/circuit/types";
import { dateCourte, delaiRestant } from "@/lib/format";
import { config } from "@/lib/config";
import { compterEnAttenteTri, lireOffres, seuilConfiance } from "@/lib/offres/lecture";
import { texteADeciderVide } from "@/lib/offres/phrase-etat";
import { clientServeur } from "@/lib/supabase/serveur";
import { actionGo, actionNoGo } from "./actions";

export const metadata: Metadata = { title: "À décider – Appao" };

const COLONNES: Colonne[] = [
  { libelle: "Offre" },
  { libelle: "Classement", largeur: "150px" },
  { libelle: "Lieu", largeur: "190px" },
  { libelle: "Date limite", largeur: "130px" },
  { libelle: "Confiance", largeur: "110px" },
];

const pluriel = (n: number, un: string, plusieurs: string) => (n === 1 ? un : plusieurs);

export default async function PageADecider({ searchParams }: PageProps<"/a-decider">) {
  const utilisateur = await exigerUtilisateur();
  const { classement: brut } = await searchParams;
  const filtre: ClassementOffre | null = brut === "peut_faire" || brut === "peut_apprendre" ? brut : null;

  const maintenant = new Date();
  const seuil = seuilConfiance();
  const offres = await lireOffres(await clientServeur(), "a_decider");
  const decide = peutDecider(utilisateur.role);

  if (offres.length === 0) {
    const enAttenteTri = await compterEnAttenteTri(await clientServeur());
    return (
      <ZoneAnnonce entete={<h1 className="text-2xl font-semibold tracking-tight">À décider</h1>}>
        <EtatVide titre="Aucune offre à décider." texte={texteADeciderVide(enAttenteTri, config.planificateurActif, maintenant)} />
      </ZoneAnnonce>
    );
  }

  const delais = new Map(offres.map((o) => [o.idweb, delaiRestant(o.dateLimite, maintenant)]));
  const nbProches = offres.filter((o) => delais.get(o.idweb)?.proche).length;
  const nbFaire = offres.filter((o) => o.classement === "peut_faire").length;
  const nbApprendre = offres.filter((o) => o.classement === "peut_apprendre").length;
  const visibles = filtre ? offres.filter((o) => o.classement === filtre) : offres;

  const entete = (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">
        {offres.length} {pluriel(offres.length, "offre à décider", "offres à décider")}
      </h1>
      <p className="mb-6 mt-1 text-sm text-encre/65">
        {nbProches === 0
          ? "Aucune date limite dans moins d'une semaine"
          : `${nbProches} ${pluriel(nbProches, "date limite", "dates limites")} dans moins d'une semaine`}
      </p>
      <Filtres
        libelle="Filtrer par classement"
        filtres={[
          { href: "/a-decider", libelle: "Toutes", actif: filtre === null },
          { href: "/a-decider?classement=peut_faire", libelle: `Peut faire (${nbFaire})`, actif: filtre === "peut_faire" },
          { href: "/a-decider?classement=peut_apprendre", libelle: `Peut apprendre (${nbApprendre})`, actif: filtre === "peut_apprendre" },
        ]}
      />
    </>
  );

  return (
    <ZoneAnnonce entete={entete}>
      {visibles.length === 0 ? (
        <EtatVide titre="Aucune offre dans ce classement." texte="Choisissez « Toutes » pour voir les autres offres." />
      ) : (
        <Tableau colonnes={COLONNES} legende="Offres à décider, par date limite">
          {visibles.map((o) => (
            <LigneOffre
              key={o.idweb}
              offre={o}
              delai={delais.get(o.idweb) ?? delaiRestant(o.dateLimite, maintenant)}
              dateLimiteCourte={o.dateLimite ? dateCourte(o.dateLimite) : null}
              aVerifier={o.confiance !== null && o.confiance < seuil}
              nbColonnes={COLONNES.length}
              actions={decide ? { go: actionGo.bind(null, o.idweb), noGo: actionNoGo.bind(null, o.idweb) } : {}}
            />
          ))}
        </Tableau>
      )}
    </ZoneAnnonce>
  );
}
