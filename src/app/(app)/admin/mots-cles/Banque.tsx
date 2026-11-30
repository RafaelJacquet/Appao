"use client";

import { useDeferredValue, useId, useRef, useState, useTransition } from "react";
import { Bouton } from "@/components/Bouton";
import { Champ } from "@/components/Champ";
import { EtatVide } from "@/components/EtatVide";
import { Saisie } from "@/components/Saisie";
import { useSignaler } from "@/components/ZoneAnnonce";
import type { ResultatAction } from "@/lib/circuit/decision";
import type { MotCle } from "@/lib/admin/mots-cles";
import { normaliser } from "@/lib/tri/mots-cles";
import { actionAjouterMots, actionBasculerMot, actionSupprimerMot } from "./actions";

/** Ajout d'un ou plusieurs mots ; la saisie est vidée si au moins un mot est ajouté. */
export function AjoutMots() {
  const signaler = useSignaler();
  const [saisie, setSaisie] = useState("");
  const [enCours, demarrer] = useTransition();
  const champ = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  return (
    <form
      className="mb-10 flex max-w-[560px] flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (enCours) return;
        demarrer(async () => {
          const r = await actionAjouterMots(saisie);
          signaler(r);
          if (r.ok) setSaisie("");
          else champ.current?.focus();
        });
      }}
    >
      <Champ
        ref={champ}
        id={id}
        libelle="Ajoutez un ou plusieurs mots, séparés par des virgules"
        aide="Une ligne ou un point-virgule séparent aussi les mots. Chaque mot fait de 2 à 60 caractères ; casse et accents sont ignorés."
        rows={3}
        value={saisie}
        onChange={(e) => setSaisie(e.target.value)}
        readOnly={enCours}
      />
      <div>
        <Bouton type="submit" aria-disabled={enCours || undefined} aria-busy={enCours || undefined}>
          {enCours ? "Ajout…" : "Ajouter"}
        </Bouton>
      </div>
    </form>
  );
}

/** Banque par ordre alphabétique, avec recherche (sans tenir compte de la casse ni des accents). */
export function ListeMots({ mots }: { mots: MotCle[] }) {
  const [recherche, setRecherche] = useState("");
  const differee = useDeferredValue(recherche);
  const id = useId();
  const cible = normaliser(differee);
  const visibles = cible === "" ? mots : mots.filter((m) => normaliser(m.mot).includes(cible));

  return (
    <section aria-labelledby={`${id}-titre`}>
      <h2 id={`${id}-titre`} className="mb-3 text-lg font-semibold tracking-tight">
        La banque
      </h2>
      <div className="mb-4 max-w-[360px]">
        <Saisie
          id={id}
          type="search"
          libelle="Rechercher un mot"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <p className="mb-2 text-sm text-encre/65" aria-live="polite">
        {cible === ""
          ? `${mots.length.toLocaleString("fr-FR")} ${mots.length > 1 ? "mots" : "mot"}, par ordre alphabétique.`
          : `${visibles.length.toLocaleString("fr-FR")} sur ${mots.length.toLocaleString("fr-FR")} ${visibles.length > 1 ? "mots correspondent" : "mot correspond"} à « ${differee.trim()} ».`}
      </p>
      {visibles.length === 0 ? (
        <EtatVide titre="Aucun mot ne correspond." texte="Essayez une partie du mot seulement, ou ajoutez-le ci-dessus." />
      ) : (
        <ul className="grid border-t border-encre/10 sm:grid-cols-2 sm:gap-x-10 xl:grid-cols-3">
          {visibles.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 border-b border-encre/[0.08] py-1.5">
              <span className={`min-w-0 break-words text-[14.5px] ${m.actif ? "font-medium" : "text-encre/60 line-through decoration-encre/30"}`}>
                {m.mot}
                {!m.actif && <span className="sr-only"> (désactivé)</span>}
              </span>
              <span className="flex flex-none items-center gap-1">
                <PetitBouton action={actionBasculerMot.bind(null, m.id)} libelle={m.actif ? "Désactiver" : "Réactiver"} complement={`le mot « ${m.mot} »`} />
                <PetitBouton action={actionSupprimerMot.bind(null, m.id)} libelle="Supprimer" complement={`le mot « ${m.mot} »`} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Bouton texte discret d'une ligne de la banque ; le résultat s'affiche dans la zone d'annonce de la page. */
function PetitBouton({ action, libelle, complement }: { action: () => Promise<ResultatAction>; libelle: string; complement: string }) {
  const signaler = useSignaler();
  const [enCours, demarrer] = useTransition();
  return (
    <button
      type="button"
      aria-disabled={enCours || undefined}
      aria-busy={enCours || undefined}
      onClick={() => !enCours && demarrer(async () => signaler(await action()))}
      className="whitespace-nowrap rounded px-1.5 py-1.5 text-[13px] font-medium text-violet underline-offset-4 hover:underline aria-disabled:cursor-wait aria-disabled:opacity-60"
    >
      {enCours ? "En cours…" : libelle}
      <span className="sr-only"> {complement}</span>
    </button>
  );
}
