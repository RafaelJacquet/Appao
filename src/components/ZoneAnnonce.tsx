"use client";

import { createContext, useCallback, useContext, useRef, useState, useTransition, type ReactNode } from "react";
import { actionDesactiverRegle } from "@/app/(app)/ecartees/actions";
import type { ResultatAction } from "@/lib/circuit/decision";
import type { ResultatAffiche } from "@/lib/offres/actions-communes";
import { Bouton } from "./Bouton";
import { Message } from "./Message";

type Signaler = (r: ResultatAffiche) => void;

const ContexteSignal = createContext<Signaler>(() => {});

/** Pour une ligne : affiche le résultat d'une action dans la zone d'annonce de la page. */
export function useSignaler(): Signaler {
  return useContext(ContexteSignal);
}

/**
 * Zone d'annonce d'une page d'offres, placée au-dessus du choix entre tableau et écran vide :
 * quand une action vide la liste, le message reste affiché et garde le focus.
 */
export function ZoneAnnonce({ entete, children }: { entete: ReactNode; children: ReactNode }) {
  const [resultat, setResultat] = useState<ResultatAffiche | null>(null);
  const [numero, setNumero] = useState(0); // remet à zéro l'état des règles à chaque nouveau résultat
  const zone = useRef<HTMLDivElement>(null);

  const signaler = useCallback((r: ResultatAffiche) => {
    setResultat(r);
    setNumero((n) => n + 1);
    // La ligne traitée quitte souvent la liste : le focus va au message plutôt qu'au vide.
    if (r.ok) zone.current?.focus();
  }, []);

  return (
    <ContexteSignal value={signaler}>
      {entete}
      <div ref={zone} tabIndex={-1} className="outline-none">
        <Message resultat={resultat} />
        {resultat?.reglesADesactiver && resultat.reglesADesactiver.length > 0 && (
          <ul key={numero} className="-mt-2 mb-6 flex flex-col gap-3 pl-3.5">
            {resultat.reglesADesactiver.map((r) => (
              <RegleContestee key={r.id} id={r.id} texte={r.texte} />
            ))}
          </ul>
        )}
      </div>
      {children}
    </ContexteSignal>
  );
}

function RegleContestee({ id, texte }: { id: number; texte: string }) {
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <li className="flex flex-col gap-1.5 text-sm sm:flex-row sm:items-center sm:gap-4">
      <span className="max-w-[70ch]">
        <span className="font-semibold">Règle n° {id} :</span> « {texte} »
      </span>
      {resultat?.ok ? (
        <span role="status" className="font-medium text-violet">
          {resultat.message}
        </span>
      ) : (
        <span className="flex flex-wrap items-center gap-3">
          <Bouton
            variante="contour"
            className="whitespace-nowrap"
            aria-disabled={enCours || undefined}
            aria-busy={enCours || undefined}
            onClick={() => !enCours && demarrer(async () => setResultat(await actionDesactiverRegle(id)))}
          >
            {enCours ? "En cours…" : `Désactiver la règle n° ${id}`}
          </Bouton>
          {resultat && (
            <span role="status" className="font-medium text-alerte">
              {resultat.message}
            </span>
          )}
        </span>
      )}
    </li>
  );
}

/** Bouton qui lance une action serveur (déjà liée à son offre) et en annonce le résultat. */
export function BoutonAction({
  action,
  libelle,
  complement,
  variante = "contour",
}: {
  action: () => Promise<ResultatAffiche>;
  libelle: string;
  /** Fin du nom accessible, masquée à l'écran : l'offre visée (« l'offre 26-115788, Ville de Grenoble »). */
  complement: string;
  variante?: "plein" | "contour";
}) {
  const signaler = useSignaler();
  const [enCours, demarrer] = useTransition();
  return (
    <Bouton
      variante={variante}
      aria-disabled={enCours || undefined}
      aria-busy={enCours || undefined}
      onClick={() => !enCours && demarrer(async () => signaler(await action()))}
      className="whitespace-nowrap"
    >
      {enCours ? "En cours…" : libelle}
      <span className="sr-only"> {complement}</span>
    </Bouton>
  );
}
