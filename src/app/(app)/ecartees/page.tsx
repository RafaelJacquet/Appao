import type { Metadata } from "next";
import Link from "next/link";
import { EtatVide } from "@/components/EtatVide";
import { Filtres } from "@/components/Filtres";
import { Tableau, type Colonne } from "@/components/Tableau";
import { BoutonAction, ZoneAnnonce } from "@/components/ZoneAnnonce";
import { peutAdministrer, peutDecider } from "@/lib/auth/droits";
import { exigerUtilisateur } from "@/lib/auth/garde";
import { dateCourte, libelleMotif, urlBoamp } from "@/lib/format";
import {
  compterEcartees,
  FILTRES_ECARTEES,
  lireEcartees,
  seuilConfiance,
  type EcartListe,
  type FiltreEcartees,
} from "@/lib/offres/lecture";
import { clientServeur } from "@/lib/supabase/serveur";
import { actionReprendre } from "./actions";

export const metadata: Metadata = { title: "Écartées – Appao" };

const LIBELLES_FILTRES: Record<FiltreEcartees, string> = {
  toutes: "Toutes",
  a_verifier: "À vérifier",
  ia: "Par l'IA",
  no_go: "NO-GO",
  date_depassee: "Date dépassée",
};

function adresse(filtre: FiltreEcartees, page = 1): string {
  const p = new URLSearchParams();
  if (filtre !== "toutes") p.set("filtre", filtre);
  if (page > 1) p.set("page", String(page));
  const q = p.toString();
  return q ? `/ecartees?${q}` : "/ecartees";
}

const LIEN = "rounded font-medium text-violet underline underline-offset-4 hover:no-underline";

export default async function PageEcartees({ searchParams }: PageProps<"/ecartees">) {
  const utilisateur = await exigerUtilisateur();
  const { filtre: brutFiltre, page: brutPage } = await searchParams;
  const filtre = FILTRES_ECARTEES.find((f) => f === brutFiltre) ?? "toutes";
  const pageDemandee = Number(typeof brutPage === "string" ? brutPage : 1);

  const supabase = await clientServeur();
  const seuil = seuilConfiance();
  const [comptes, { ecarts, page, nbPages }] = await Promise.all([
    compterEcartees(supabase, seuil),
    lireEcartees(supabase, filtre, pageDemandee, seuil),
  ]);
  const decide = peutDecider(utilisateur.role);
  const administre = peutAdministrer(utilisateur.role);

  if (comptes.toutes === 0) {
    return (
      <ZoneAnnonce entete={<h1 className="text-2xl font-semibold tracking-tight">Écartées</h1>}>
        <EtatVide
          titre="Aucune offre écartée."
          texte="Les offres écartées par l'IA, par un NO-GO ou parce que leur date limite est passée s'affichent ici."
        />
      </ZoneAnnonce>
    );
  }

  const colonnes: Colonne[] = [
    { libelle: "Client", largeur: "22%" },
    { libelle: "Raison" },
    { libelle: "Règle", largeur: "24%" },
    { libelle: "Écartée le", largeur: "100px" },
    { libelle: "N° d'avis", largeur: "110px" },
    ...(decide ? [{ libelle: "Action", largeur: "120px", masque: true }] : []),
  ];

  const nbAVerifier = comptes.a_verifier;
  const entete = (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">
        {comptes.toutes} {comptes.toutes === 1 ? "offre écartée" : "offres écartées"}
      </h1>
      <p className="mb-6 mt-1 text-sm text-encre/65">
        {nbAVerifier > 0
          ? `${nbAVerifier} ${nbAVerifier === 1 ? "écartée" : "écartées"} avec une confiance faible, à vérifier en premier`
          : "Écartées par l'IA, par un NO-GO ou parce que leur date limite est passée"}
      </p>
      <Filtres
        libelle="Filtrer par raison"
        filtres={FILTRES_ECARTEES.map((f) => ({
          href: adresse(f),
          libelle: f === "toutes" ? LIBELLES_FILTRES[f] : `${LIBELLES_FILTRES[f]} (${comptes[f]})`,
          actif: f === filtre,
        }))}
      />
    </>
  );

  return (
    <ZoneAnnonce entete={entete}>
      {ecarts.length === 0 ? (
        <EtatVide titre="Aucune offre écartée pour ce filtre." texte="Choisissez « Toutes » pour voir les autres offres." />
      ) : (
        <Tableau colonnes={colonnes} legende="Offres écartées, les confiances faibles en tête">
          {ecarts.map((e) => (
            <LigneEcart
              key={e.idweb}
              ecart={e}
              aVerifier={e.confiance !== null && e.confiance < seuil}
              decide={decide}
              administre={administre}
            />
          ))}
        </Tableau>
      )}

      {nbPages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          {page > 1 && (
            <Link href={adresse(filtre, page - 1)} className={LIEN}>
              Page précédente
            </Link>
          )}
          <span className="text-encre/65" aria-current="page">
            Page {page} sur {nbPages}
          </span>
          {page < nbPages && (
            <Link href={adresse(filtre, page + 1)} className={LIEN}>
              Page suivante
            </Link>
          )}
        </nav>
      )}
    </ZoneAnnonce>
  );
}

function LigneEcart({
  ecart: e,
  aVerifier,
  decide,
  administre,
}: {
  ecart: EcartListe;
  aVerifier: boolean;
  decide: boolean;
  administre: boolean;
}) {
  const reprenable = e.motif === "ia" || e.motif === "no_go";
  // Date dépassée : la raison dit déjà le motif, on ne le répète pas.
  const raison = e.raison ?? (e.motif === "date_depassee" ? "Date limite dépassée" : "Raison non précisée");
  return (
    <tr className="ligne-simple">
      <td>
        <span className="font-semibold">{e.client ?? "Client non précisé"}</span>
        {aVerifier && (
          <span className="mt-0.5 block text-[13px] font-semibold text-violet">Confiance {e.confiance} %, à vérifier</span>
        )}
      </td>
      <td data-libelle="Raison">
        <span>{raison}</span>
        {e.motif !== "date_depassee" && <span className="mt-0.5 block text-[13px] text-encre/65">{libelleMotif(e.motif)}</span>}
      </td>
      <td data-libelle="Règle">
        {e.regle ? (
          administre ? (
            <Link href={`/admin/fiche-contexte#regle-${e.regle.id}`} className="rounded text-violet underline underline-offset-4 hover:no-underline">
              {e.regle.texte}
            </Link>
          ) : (
            <span>{e.regle.texte}</span>
          )
        ) : (
          <span className="text-encre/65">Aucune</span>
        )}
      </td>
      <td data-libelle="Écartée le" className="whitespace-nowrap">
        {dateCourte(e.ecarteLe)}
      </td>
      <td data-libelle="N° d'avis" className="whitespace-nowrap">
        <a href={urlBoamp(e.idweb)} target="_blank" rel="noopener noreferrer" className={`${LIEN} font-normal tabular-nums`}>
          {e.idweb}
          <span className="sr-only">{" (avis sur le BOAMP, s'ouvre dans un nouvel onglet)"}</span>
        </a>
      </td>
      {decide && (
        <td className="cellule-action text-right">
          {reprenable && (
            <BoutonAction
              action={actionReprendre.bind(null, e.idweb)}
              libelle="Reprendre"
              complement={`l'offre ${e.idweb}${e.client ? `, ${e.client}` : ""}`}
            />
          )}
        </td>
      )}
    </tr>
  );
}
