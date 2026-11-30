import type { Metadata } from "next";
import { EtatVide } from "@/components/EtatVide";
import { LigneOffre } from "@/components/LigneOffre";
import { Tableau, type Colonne } from "@/components/Tableau";
import { ZoneAnnonce } from "@/components/ZoneAnnonce";
import { peutDecider } from "@/lib/auth/droits";
import { exigerUtilisateur } from "@/lib/auth/garde";
import { dateCourte, delaiRestant } from "@/lib/format";
import { lireOffres, seuilConfiance } from "@/lib/offres/lecture";
import { clientServeur } from "@/lib/supabase/serveur";
import { actionAnnulerGo } from "./actions";

export const metadata: Metadata = { title: "Retenues – Appao" };

const COLONNES: Colonne[] = [
  { libelle: "Offre" },
  { libelle: "Classement", largeur: "150px" },
  { libelle: "Lieu", largeur: "170px" },
  { libelle: "Date limite", largeur: "120px" },
  { libelle: "Confiance", largeur: "100px" },
  { libelle: "Décidée par", largeur: "140px" },
  { libelle: "le", largeur: "80px" },
];

export default async function PageRetenues() {
  const utilisateur = await exigerUtilisateur();
  const maintenant = new Date();
  const seuil = seuilConfiance();
  const offres = await lireOffres(await clientServeur(), "retenue");
  const decide = peutDecider(utilisateur.role);

  const entete =
    offres.length === 0 ? (
      <h1 className="text-2xl font-semibold tracking-tight">Retenues</h1>
    ) : (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">
          {offres.length} {offres.length === 1 ? "offre retenue" : "offres retenues"}
        </h1>
        <p className="mb-6 mt-1 text-sm text-encre/65">Les offres qui ont reçu un GO, par date limite.</p>
      </>
    );

  return (
    <ZoneAnnonce entete={entete}>
      {offres.length === 0 ? (
        <EtatVide
          titre="Aucune offre retenue pour l'instant."
          texte="Les offres qui reçoivent un GO dans « À décider » s'affichent ici."
        />
      ) : (
        <Tableau colonnes={COLONNES} legende="Offres retenues, par date limite">
          {offres.map((o) => (
            <LigneOffre
              key={o.idweb}
              offre={o}
              delai={delaiRestant(o.dateLimite, maintenant)}
              dateLimiteCourte={o.dateLimite ? dateCourte(o.dateLimite) : null}
              aVerifier={o.confiance !== null && o.confiance < seuil}
              decision={{ par: o.decideParNom ?? "Inconnu", le: o.decideLe ? dateCourte(o.decideLe) : "Inconnu" }}
              nbColonnes={COLONNES.length}
              actions={decide ? { annulerGo: actionAnnulerGo.bind(null, o.idweb) } : {}}
            />
          ))}
        </Tableau>
      )}
    </ZoneAnnonce>
  );
}
