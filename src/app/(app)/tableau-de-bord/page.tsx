import type { Metadata } from "next";
import { Filtres } from "@/components/Filtres";
import { Tableau, type Colonne } from "@/components/Tableau";
import { exigerUtilisateur } from "@/lib/auth/garde";
import { lireCompteurs } from "@/lib/offres/compteurs";
import { phraseEtat, pluriel } from "@/lib/offres/phrase-etat";
import { clientServeur } from "@/lib/supabase/serveur";

export const metadata: Metadata = { title: "Tableau de bord – Appao" };

const PERIODES = [7, 30, 90] as const;
type Periode = (typeof PERIODES)[number];
const PERIODE_DEFAUT: Periode = 30;

const nombre = new Intl.NumberFormat("fr-FR");

const SANS_OBJET = "Sans objet";

function part(n: number, total: number): string {
  if (total === 0) return SANS_OBJET;
  return `${Math.round((n / total) * 100)} %`;
}

export default async function PageTableauDeBord({ searchParams }: PageProps<"/tableau-de-bord">) {
  await exigerUtilisateur();
  const { periode: brute } = await searchParams;
  const periode = PERIODES.find((p) => String(p) === brute) ?? PERIODE_DEFAUT;

  const maintenant = new Date();
  const depuis = new Date(maintenant.getTime() - periode * 86_400_000);
  const compteurs = await lireCompteurs(await clientServeur(), depuis);

  const colonnes: Colonne[] = [
    { libelle: "Étape" },
    { libelle: "Nombre", largeur: "120px", droite: true },
    { libelle: "Part des nouveaux avis", largeur: "200px", droite: true },
  ];
  const lignes: [string, number, string][] = [
    // Avis nouveaux seulement : la collecte automatique relit les avis du jour à chaque passage.
    ["Nouveaux avis", compteurs.avisNouveaux, part(compteurs.avisNouveaux, compteurs.avisNouveaux)],
    ["Écartés par mots-clés", compteurs.ecartesMots, part(compteurs.ecartesMots, compteurs.avisNouveaux)],
    ["Écartés par l'IA", compteurs.ecartesIa, part(compteurs.ecartesIa, compteurs.avisNouveaux)],
    // Décisions de la période : pas des avis arrivés pendant la période, donc pas de part.
    ["Retenues (GO)", compteurs.go, SANS_OBJET],
    ["Écartés (NO-GO)", compteurs.noGo, SANS_OBJET],
  ];

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Tableau de bord</h1>
      <p className="mb-6 mt-1 max-w-[70ch] text-[17px]">{phraseEtat(compteurs, maintenant)}</p>

      <Filtres
        libelle="Choisir la période"
        filtres={PERIODES.map((p) => ({
          href: `/tableau-de-bord?periode=${p}`,
          libelle: `${p} jours`,
          actif: p === periode,
        }))}
      />

      <p className="mb-2 mt-6 text-sm text-encre/65">
        {`Sur les ${periode} derniers jours, ${pluriel(compteurs.collectes, "collecte terminée", "collectes terminées")}`}
        {compteurs.collectesEchouees > 0 &&
          ` (dont ${compteurs.collectesEchouees} ${compteurs.collectesEchouees === 1 ? "a échoué" : "ont échoué"})`}
        {"."}
        {compteurs.collecteEnCours && " Une collecte est en cours : ses chiffres apparaîtront à la fin."}
      </p>
      <Tableau colonnes={colonnes} legende={`Du tri des avis aux décisions, sur les ${periode} derniers jours`}>
        {lignes.map(([etape, n, partEtape]) => (
          <tr key={etape} className="ligne-simple">
            <td className="font-medium">{etape}</td>
            <td data-libelle="Nombre" className="cellule-nombre tabular-nums">
              {nombre.format(n)}
            </td>
            <td data-libelle="Part des nouveaux avis" className="cellule-nombre tabular-nums">
              {partEtape}
            </td>
          </tr>
        ))}
      </Tableau>

      <p className="mt-4 max-w-[70ch] text-sm text-encre/65">
        {"Les GO et NO-GO sont les décisions prises pendant la période, sur des avis reçus à n'importe quelle date."}
      </p>

      {compteurs.enAttenteTri > 0 && (
        <p className="mt-4 max-w-[70ch] text-sm">
          {pluriel(compteurs.enAttenteTri, "offre attend", "offres attendent")}
          {" le tri par l'IA et "}
          {compteurs.enAttenteTri === 1 ? "ne figure" : "ne figurent"}
          {" pas encore parmi les offres à décider."}
        </p>
      )}
    </>
  );
}
