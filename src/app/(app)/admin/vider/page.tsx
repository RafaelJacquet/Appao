import type { Metadata } from "next";
import { collecteEnCours } from "@/lib/admin/collecte";
import { compterAvantVidage } from "@/lib/admin/vidage";
import { exigerRole } from "@/lib/auth/garde";
import { clientAdmin } from "@/lib/supabase/admin";
import { Confirmation } from "./Confirmation";

export const metadata: Metadata = { title: "Vider les offres – Appao" };

export default async function PageVider() {
  await exigerRole("administrateur");
  const client = clientAdmin();
  const [comptes, enCours] = await Promise.all([compterAvantVidage(client), collecteEnCours(client)]);

  return (
    <div className="max-w-[70ch]">
      <h1 className="text-2xl font-semibold tracking-tight">Vider les offres</h1>
      <p className="mb-8 mt-1 text-sm text-encre/65">
        {"Remet Appao à zéro : la collecte suivante traite tous les avis comme nouveaux. Utile après une refonte des mots-clés, pour retrier ce qu'ils avaient écarté."}
      </p>

      <div className="grid gap-8 text-[15px] leading-relaxed sm:grid-cols-2">
        <section aria-labelledby="titre-efface">
          <h2 id="titre-efface" className="mb-2 text-base font-semibold">
            Ce qui est effacé
          </h2>
          <ul className="list-disc space-y-1 pl-5 marker:text-encre/40">
            <li>les offres en attente de tri, à décider et retenues ;</li>
            <li>les décisions GO et NO-GO ;</li>
            <li>toutes les offres écartées ;</li>
            <li>les règles apprises ;</li>
            <li>{"l'historique des collectes."}</li>
          </ul>
        </section>
        <section aria-labelledby="titre-conserve">
          <h2 id="titre-conserve" className="mb-2 text-base font-semibold">
            Ce qui est conservé
          </h2>
          <ul className="list-disc space-y-1 pl-5 marker:text-encre/40">
            <li>les comptes ;</li>
            <li>les mots-clés ;</li>
            <li>le socle de la fiche contexte.</li>
          </ul>
        </section>
      </div>

      <section aria-labelledby="titre-vidage" className="mt-12 border-t-2 border-alerte/70 pt-6">
        <h2 id="titre-vidage" className="text-base font-semibold text-alerte">
          Action définitive
        </h2>
        <p className="mb-5 mt-1 text-sm text-encre/80">
          {"Rien ne peut être récupéré ensuite. Le vidage est refusé pendant une collecte."}
        </p>
        <Confirmation comptes={comptes} collecteEnCours={enCours !== null} />
      </section>
    </div>
  );
}
