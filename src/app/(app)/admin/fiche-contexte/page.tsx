import type { Metadata } from "next";
import { EtatVide } from "@/components/EtatVide";
import { ZoneAnnonce } from "@/components/ZoneAnnonce";
import { lirePageFiche } from "@/lib/admin/fiche";
import { exigerRole } from "@/lib/auth/garde";
import { dateCourte, libelleClassement } from "@/lib/format";
import type { DecisionRecente } from "@/lib/ia/fiche-contexte";
import { clientAdmin } from "@/lib/supabase/admin";
import { EditeurSocle, RegleApprise } from "./Fiche";

export const metadata: Metadata = { title: "Fiche contexte – Appao" };

const H2 = "text-lg font-semibold tracking-tight";

export default async function PageFicheContexte() {
  await exigerRole("administrateur");
  const fiche = await lirePageFiche(clientAdmin());
  const nbContestees = fiche.regles.filter((r) => r.contestee).length;
  const nbActives = fiche.regles.filter((r) => r.active).length;

  const entete = (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Fiche contexte</h1>
      <p className="mb-6 mt-1 max-w-[70ch] text-sm text-encre/65">
        {"L'IA lit cette fiche avant chaque avis à trier : le socle, les règles apprises actives et les 30 dernières décisions."}
      </p>
    </>
  );

  return (
    <ZoneAnnonce entete={entete}>
      <section aria-labelledby="titre-socle" className="max-w-[80ch]">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="titre-socle" className={H2}>
            Le socle
          </h2>
          {fiche.socle.provisoire && (
            <span className="rounded border border-alerte/50 px-1.5 text-[12.5px] font-semibold leading-[20px] text-alerte">Socle provisoire</span>
          )}
        </div>
        <p className="mb-4 text-sm text-encre/65">
          {fiche.socle.provisoire
            ? "Ce texte sert à tester le circuit. Remplacez-le par la présentation validée par FrenchFlair : ce qu'elle fait, ce qu'elle ne fait pas, ses contraintes."
            : `Ce que FrenchFlair fait, ce qu'elle ne fait pas, ses contraintes.${
                fiche.socle.modifieLe
                  ? ` Modifié le ${dateCourte(fiche.socle.modifieLe)}${fiche.socle.modifiePar ? ` par ${fiche.socle.modifiePar}` : ""}.`
                  : ""
              }`}
        </p>
        <EditeurSocle contenu={fiche.socle.contenu} />
      </section>

      <section aria-labelledby="titre-regles" className="mt-14 max-w-[80ch]">
        <h2 id="titre-regles" className={H2}>
          Les règles apprises
        </h2>
        <p className="mb-2 mt-1 text-sm text-encre/65">
          {fiche.regles.length === 0
            ? "Chaque NO-GO justifié produit une règle, active tout de suite."
            : `${nbActives} ${nbActives > 1 ? "actives" : "active"} sur ${fiche.regles.length}${
                nbContestees > 0 ? `, dont ${nbContestees} ${nbContestees > 1 ? "contestées, en tête" : "contestée, en tête"}` : ""
              }. Chaque NO-GO justifié produit une règle, active tout de suite.`}
        </p>
        {fiche.regles.length === 0 ? (
          <EtatVide titre="Aucune règle apprise." texte="Les règles s'affichent ici dès le premier NO-GO." />
        ) : (
          <ol className="border-t border-encre/10">
            {fiche.regles.map((r) => (
              // La clé suit le texte enregistré : après une modification, la zone repart du texte en base.
              <RegleApprise key={`${r.id}:${r.texte}`} regle={r} dateOrigine={r.creeLe ? dateCourte(r.creeLe) : null} />
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="titre-decisions" className="mt-14 max-w-[80ch]">
        <h2 id="titre-decisions" className={H2}>
          Les dernières décisions
        </h2>
        <p className="mb-3 mt-1 text-sm text-encre/65">{"Les 30 plus récentes, telles que l'IA les lit : des exemples du jugement de l'expert."}</p>
        {fiche.decisions.length === 0 ? (
          <EtatVide titre="Aucune décision pour l'instant." texte="Les GO et les NO-GO s'affichent ici." />
        ) : (
          <ol className="border-t border-encre/10 text-sm">
            {fiche.decisions.map((d, i) => (
              <Decision key={i} decision={d} />
            ))}
          </ol>
        )}
      </section>

      <details className="mt-14 max-w-[80ch] border-t border-encre/10 pt-4">
        <summary className="cursor-pointer rounded text-sm font-semibold text-violet">{"Voir le texte exact envoyé à l'IA"}</summary>
        <p className="mt-3 text-[13px] text-encre/65">{"Seules les règles actives y figurent. Ce texte précède chaque avis à trier."}</p>
        <pre className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-violet/[0.04] p-4 font-sans text-[13.5px] leading-relaxed">
          {fiche.texteIa}
        </pre>
      </details>
    </ZoneAnnonce>
  );
}

function Decision({ decision: d }: { decision: DecisionRecente }) {
  const client = d.client?.trim() || "Client non précisé";
  return (
    <li className="flex flex-col gap-0.5 border-b border-encre/[0.08] py-3 sm:flex-row sm:gap-4">
      <span className="w-[150px] flex-none font-semibold">
        {d.sens === "go" ? `GO, ${libelleClassement(d.classement).toLowerCase()}` : "NO-GO"}
      </span>
      <span className="min-w-0">
        <span className="block">{d.sens === "go" ? d.objet : d.raison || "Sans justification"}</span>
        <span className="block text-[13px] text-encre/65">{client}</span>
      </span>
    </li>
  );
}
