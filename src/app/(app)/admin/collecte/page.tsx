import type { Metadata } from "next";
import { EtatVide } from "@/components/EtatVide";
import { Tableau, type Colonne } from "@/components/Tableau";
import { collecteEnCours, lireHistorique, type LigneHistorique } from "@/lib/admin/collecte";
import { coutLisible, detailCout, dureeLisible, phrasesBilan } from "@/lib/admin/phrases-collecte";
import { exigerRole } from "@/lib/auth/garde";
import { config } from "@/lib/config";
import { quandCollecte } from "@/lib/format";
import { clientAdmin } from "@/lib/supabase/admin";
import { Progression } from "./Progression";

export const metadata: Metadata = { title: "Collecte – Appao" };

export default async function PageCollecte() {
  await exigerRole("administrateur");
  const cleIa = config.cleIa !== null;
  const client = clientAdmin();
  const [enCours, historique] = await Promise.all([collecteEnCours(client), lireHistorique(client)]);
  const maintenant = new Date();

  const colonnes: Colonne[] = [
    { libelle: "Lancée", largeur: "170px" },
    { libelle: "Par", largeur: "190px" },
    { libelle: "Durée", largeur: "110px" },
    { libelle: "Coût", largeur: "130px", droite: true },
    { libelle: "Bilan" },
  ];

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Collecte</h1>
      <p className="mb-6 mt-1 max-w-[70ch] text-sm text-encre/65">
        {config.planificateurActif
          ? "Appao collecte les avis du BOAMP chaque jour à 7h et à 19h. Vous pouvez aussi lancer une collecte des 300 derniers avis : les avis déjà connus ne repassent ni par les mots-clés ni par l'IA."
          : "La collecte automatique est désactivée. Vous pouvez lancer une collecte des 300 derniers avis : les avis déjà connus ne repassent ni par les mots-clés ni par l'IA."}
      </p>

      {!cleIa && (
        <p className="mb-6 max-w-[70ch] border-l-2 border-alerte py-1 pl-3 text-sm font-medium text-alerte">
          {"Sans clé d'API Claude, la collecte s'arrête après le tri par mots-clés."}
        </p>
      )}

      <Progression initiale={enCours} />

      <h2 className="mb-3 mt-12 text-lg font-semibold tracking-tight">Historique</h2>
      {historique.length === 0 ? (
        <EtatVide titre="Aucune collecte pour l'instant." texte="Les collectes automatiques et manuelles s'affichent ici, erreurs comprises." />
      ) : (
        <Tableau colonnes={colonnes} legende="Les 30 dernières collectes, les plus récentes d'abord">
          {historique.map((c) => (
            <LigneCollecte key={c.id} collecte={c} maintenant={maintenant} />
          ))}
        </Tableau>
      )}
      {historique.length > 0 && (
        <p className="mt-3 max-w-[70ch] text-[13px] text-encre/65">
          {"Le coût couvre le tri par l'IA pendant la collecte, pas les règles apprises ni les reprises."}
        </p>
      )}
    </>
  );
}

function LigneCollecte({ collecte: c, maintenant }: { collecte: LigneHistorique; maintenant: Date }) {
  const par = c.declencheur === "auto" ? "Automatique" : `Manuelle${c.lancePar ? `, par ${c.lancePar}` : ""}`;
  return (
    <tr className="ligne-simple">
      <td className="font-semibold">{quandCollecte(c.debut, maintenant).replace(/^./, (x) => x.toUpperCase())}</td>
      <td data-libelle="Par">{par}</td>
      <td data-libelle="Durée" className="whitespace-nowrap tabular-nums">
        {dureeLisible(c.debut, c.fin) ?? "En cours"}
      </td>
      <td data-libelle="Coût" className="cellule-nombre whitespace-nowrap tabular-nums" title={c.statut === "en_cours" ? undefined : detailCout(c)}>
        {c.statut === "en_cours" ? "En cours" : coutLisible(c)}
      </td>
      <td data-libelle="Bilan">
        {c.statut === "en_cours" ? (
          // La progression vivante est au-dessus : pas de chiffres figés au chargement ici.
          <span className="font-medium text-violet">En cours, voir ci-dessus</span>
        ) : (
          <>
            {c.statut === "echouee" && <span className="block font-semibold text-alerte">{c.erreur ?? "La collecte a échoué."}</span>}
            {(c.statut === "terminee" || c.nbRecus > 0) &&
              phrasesBilan(c).map((phrase) => (
                <span key={phrase} className="block">
                  {phrase}
                </span>
              ))}
            {c.avertissement && <span className="mt-0.5 block text-[13px] font-medium text-alerte">{c.avertissement}</span>}
          </>
        )}
      </td>
    </tr>
  );
}
