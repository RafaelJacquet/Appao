"use client";

import { useEffect, useId, useRef, useState, useTransition, type Ref } from "react";
import { Bouton } from "@/components/Bouton";
import { Champ } from "@/components/Champ";
import { BoutonAction, useSignaler } from "@/components/ZoneAnnonce";
import type { RegleAffichee } from "@/lib/admin/fiche";
import { urlBoamp } from "@/lib/format";
import { actionBasculerRegle, actionEnregistrerSocle, actionModifierRegle, actionSupprimerRegle } from "./actions";

/** Zone de texte du socle et bouton « Enregistrer le socle ». */
export function EditeurSocle({ contenu }: { contenu: string }) {
  const signaler = useSignaler();
  const [texte, setTexte] = useState(contenu);
  const [enCours, demarrer] = useTransition();
  const id = useId();
  const modifie = texte !== contenu;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (enCours) return;
        demarrer(async () => signaler(await actionEnregistrerSocle(texte)));
      }}
    >
      <Champ
        id={id}
        libelle="Texte du socle"
        rows={18}
        maxLength={20000}
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        readOnly={enCours}
        className="font-sans text-[14.5px] leading-relaxed"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Bouton type="submit" aria-disabled={enCours || undefined} aria-busy={enCours || undefined}>
          {enCours ? "Enregistrement…" : "Enregistrer le socle"}
        </Bouton>
        {modifie && !enCours && (
          <Bouton variante="lien" onClick={() => setTexte(contenu)}>
            Annuler les modifications
          </Bouton>
        )}
      </div>
    </form>
  );
}

function Etat({ regle: r }: { regle: RegleAffichee }) {
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {r.active ? (
        <span className="rounded border border-violet/40 px-1.5 text-[12px] font-medium leading-[18px] text-violet">active</span>
      ) : (
        <span className="rounded border border-encre/25 px-1.5 text-[12px] font-medium leading-[18px] text-encre/70">désactivée</span>
      )}
      {r.contestee && (
        <span className="rounded border border-alerte/50 px-1.5 text-[12px] font-semibold leading-[18px] text-alerte">contestée</span>
      )}
    </span>
  );
}

/** Une règle apprise : texte modifiable, décision d'origine, état, et ses commandes. Ancre `regle-ID`. */
export function RegleApprise({ regle: r, dateOrigine }: { regle: RegleAffichee; dateOrigine: string | null }) {
  const signaler = useSignaler();
  const [texte, setTexte] = useState(r.texte);
  const [enCours, demarrer] = useTransition();
  const [confirmerSuppression, setConfirmerSuppression] = useState(false);
  const boutonSupprimer = useRef<HTMLButtonElement>(null);
  const boutonConfirmer = useRef<HTMLButtonElement>(null);
  const id = useId();
  const modifiee = texte.trim() !== r.texte;

  useEffect(() => {
    if (confirmerSuppression) boutonConfirmer.current?.focus();
  }, [confirmerSuppression]);

  const origine = [
    r.auteur ? `NO-GO décidé par ${r.auteur}` : "NO-GO",
    dateOrigine ? `le ${dateOrigine}` : null,
    r.origineClient ? `pour ${r.origineClient}` : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li id={`regle-${r.id}`} className="regle scroll-mt-6 border-b border-encre/[0.08] py-5">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-semibold">Règle n° {r.id}</span>
        <Etat regle={r} />
      </div>

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (enCours || !modifiee) return;
          demarrer(async () => signaler(await actionModifierRegle(r.id, texte)));
        }}
      >
        <Champ
          id={id}
          libelle={`Texte de la règle n° ${r.id}`}
          // Tout le texte visible sans défilement interne : hauteur ajustée au contenu (field-sizing),
          // et, pour les navigateurs qui l'ignorent, assez de lignes pour un écran de téléphone.
          rows={Math.max(3, Math.ceil(texte.length / 36))}
          maxLength={500}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          readOnly={enCours}
          className={`min-h-[4.75rem] [field-sizing:content] ${r.active ? "" : "text-encre/70"}`}
        />
        {modifiee && (
          <div className="flex flex-wrap items-center gap-3">
            <Bouton type="submit" variante="plein" aria-disabled={enCours || undefined}>
              Enregistrer la règle<span className="sr-only"> n° {r.id}</span>
            </Bouton>
            <Bouton variante="lien" onClick={() => setTexte(r.texte)}>
              Annuler
            </Bouton>
          </div>
        )}
      </form>

      <p className="mt-3 text-[13.5px] text-encre/80">
        <span className="text-encre/65">Origine : </span>
        {origine}
        {r.origineIdweb && (
          <>
            {", offre "}
            <a
              href={urlBoamp(r.origineIdweb)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded text-violet underline underline-offset-4 hover:no-underline"
            >
              {r.origineIdweb}
              <span className="sr-only">{" (avis sur le BOAMP, s'ouvre dans un nouvel onglet)"}</span>
            </a>
          </>
        )}
        {"."}
        {r.originePhrase && <span className="mt-0.5 block italic">« {r.originePhrase} »</span>}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {confirmerSuppression ? (
          <>
            <span className="text-sm font-medium text-alerte">Supprimer définitivement la règle n° {r.id} ?</span>
            <BoutonConfirmer
              boutonRef={boutonConfirmer}
              onConfirmer={() =>
                demarrer(async () => {
                  const resultat = await actionSupprimerRegle(r.id);
                  signaler(resultat);
                  if (!resultat.ok) setConfirmerSuppression(false);
                })
              }
              enCours={enCours}
              id={r.id}
            />
            <Bouton
              variante="lien"
              onClick={() => {
                setConfirmerSuppression(false);
                requestAnimationFrame(() => boutonSupprimer.current?.focus());
              }}
            >
              Annuler
            </Bouton>
          </>
        ) : (
          <>
            <BoutonAction
              action={actionBasculerRegle.bind(null, r.id)}
              libelle={r.active ? "Désactiver" : "Réactiver"}
              complement={`la règle n° ${r.id}`}
            />
            <Bouton ref={boutonSupprimer} variante="contour" onClick={() => setConfirmerSuppression(true)}>
              Supprimer<span className="sr-only"> la règle n° {r.id}</span>
            </Bouton>
          </>
        )}
      </div>
    </li>
  );
}

function BoutonConfirmer({
  boutonRef,
  onConfirmer,
  enCours,
  id,
}: {
  boutonRef: Ref<HTMLButtonElement>;
  onConfirmer: () => void;
  enCours: boolean;
  id: number;
}) {
  return (
    <button
      ref={boutonRef}
      type="button"
      className="rounded-lg border border-alerte/60 bg-fond px-5 py-[9px] text-sm font-semibold text-alerte hover:border-alerte aria-disabled:cursor-wait aria-disabled:opacity-60"
      aria-disabled={enCours || undefined}
      aria-busy={enCours || undefined}
      onClick={() => !enCours && onConfirmer()}
    >
      {enCours ? "Suppression…" : "Oui, supprimer"}
      <span className="sr-only"> la règle n° {id}</span>
    </button>
  );
}
