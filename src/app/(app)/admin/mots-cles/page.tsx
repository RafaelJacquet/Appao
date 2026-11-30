import type { Metadata } from "next";
import { ZoneAnnonce } from "@/components/ZoneAnnonce";
import { lireMots } from "@/lib/admin/mots-cles";
import { exigerRole } from "@/lib/auth/garde";
import { clientAdmin } from "@/lib/supabase/admin";
import { AjoutMots, ListeMots } from "./Banque";

export const metadata: Metadata = { title: "Mots-clés – Appao" };

/** En dessous, l'interface prévient (sans bloquer) : le filtre risque d'écarter des offres utiles. */
const SEUIL_ALERTE = 100;

export default async function PageMotsCles() {
  await exigerRole("administrateur");
  const mots = await lireMots(clientAdmin());
  const actifs = mots.filter((m) => m.actif).length;
  const inactifs = mots.length - actifs;

  const entete = (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">
        {actifs.toLocaleString("fr-FR")} {actifs > 1 ? "mots actifs" : "mot actif"}
      </h1>
      <p className="mb-6 mt-1 max-w-[70ch] text-sm text-encre/65">
        {inactifs > 0 && `Et ${inactifs.toLocaleString("fr-FR")} ${inactifs > 1 ? "désactivés" : "désactivé"}. `}
        {"Un avis sans aucun de ces mots est écarté sans passer par l'IA. Un mot ajouté ne s'applique qu'aux prochaines collectes."}
      </p>
      {actifs < SEUIL_ALERTE && (
        <p className="mb-6 max-w-[70ch] border-l-2 border-alerte py-1 pl-3 text-sm font-medium text-alerte">
          {`Moins de ${SEUIL_ALERTE} mots actifs : le filtre risque d'écarter des offres utiles. Les avis écartés par mots-clés ne sont jamais repêchés.`}
        </p>
      )}
    </>
  );

  return (
    <ZoneAnnonce entete={entete}>
      <AjoutMots />
      <ListeMots mots={mots} />
    </ZoneAnnonce>
  );
}
