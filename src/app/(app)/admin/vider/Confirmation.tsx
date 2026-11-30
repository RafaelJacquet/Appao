"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Bouton } from "@/components/Bouton";
import { Message } from "@/components/Message";
import { Saisie } from "@/components/Saisie";
import { MOT_DE_CONFIRMATION } from "@/lib/admin/constantes";
import { phraseRecapitulatif, phraseSupprime, type ComptesVidage } from "@/lib/admin/phrases-vidage";
import type { ResultatAction } from "@/lib/circuit/decision";
import { actionVider } from "./actions";

/**
 * Deux étapes contre le clic accidentel : « Vider les offres… » ouvre un récapitulatif chiffré,
 * puis « Tout supprimer » ne s'active que si la saisie vaut exactement RÉINITIALISER.
 * Le serveur refait la comparaison.
 */
export function Confirmation({ comptes, collecteEnCours }: { comptes: ComptesVidage; collecteEnCours: boolean }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  const [supprime, setSupprime] = useState<ComptesVidage | null>(null);
  const [enCours, demarrer] = useTransition();
  const champ = useRef<HTMLInputElement>(null);
  const boutonOuvrir = useRef<HTMLButtonElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const refermeParAnnuler = useRef(false);
  const id = useId();
  const exact = saisie === MOT_DE_CONFIRMATION;

  useEffect(() => {
    if (ouvert) champ.current?.focus();
    else if (refermeParAnnuler.current) {
      refermeParAnnuler.current = false;
      boutonOuvrir.current?.focus();
    }
  }, [ouvert]);

  const annuler = () => {
    if (enCours) return;
    refermeParAnnuler.current = true;
    setOuvert(false);
    setSaisie("");
  };

  const confirmer = () => {
    if (!exact || enCours) return;
    demarrer(async () => {
      const r = await actionVider(saisie);
      setResultat(r);
      if (r.ok) {
        setSupprime(r.supprime);
        setOuvert(false);
        setSaisie("");
        router.refresh();
      }
      zone.current?.focus();
    });
  };

  return (
    <div>
      <div ref={zone} tabIndex={-1} className="outline-none">
        {supprime ? (
          <div role="status" className="mb-6 border-l-2 border-violet py-1 pl-4">
            <p className="text-sm font-semibold text-violet">Les offres ont été vidées.</p>
            <p className="mt-1 text-[15px]">{phraseSupprime(supprime)}</p>
            <p className="mt-1 text-[13px] text-encre/65">{"Comptes, mots-clés et socle sont intacts. La prochaine collecte traitera tous les avis comme nouveaux."}</p>
          </div>
        ) : (
          <Message resultat={resultat} />
        )}
      </div>

      {!ouvert ? (
        <>
          {collecteEnCours && (
            <p className="mb-4 text-sm font-medium text-alerte">{"Une collecte est en cours : attendez qu'elle se termine pour vider les offres."}</p>
          )}
          <Bouton ref={boutonOuvrir} variante="contour" onClick={() => setOuvert(true)}>
            Vider les offres…
          </Bouton>
        </>
      ) : (
        <form
          className="flex flex-col gap-4 rounded-lg border border-alerte/40 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            confirmer();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") annuler();
          }}
        >
          <p className="text-[15px] font-semibold">{phraseRecapitulatif(comptes)}</p>
          <div className="max-w-[320px]">
            <Saisie
              ref={champ}
              id={`${id}-saisie`}
              libelle={`Tapez ${MOT_DE_CONFIRMATION} pour confirmer`}
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              readOnly={enCours}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!exact}
              aria-disabled={enCours || undefined}
              aria-busy={enCours || undefined}
              className="rounded-lg bg-alerte px-6 py-2.5 text-sm font-semibold text-white hover:bg-alerte/90 disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-wait aria-disabled:opacity-60"
            >
              {enCours ? "Suppression…" : "Tout supprimer"}
            </button>
            <Bouton variante="lien" onClick={annuler} aria-disabled={enCours || undefined}>
              Annuler
            </Bouton>
          </div>
        </form>
      )}
    </div>
  );
}
