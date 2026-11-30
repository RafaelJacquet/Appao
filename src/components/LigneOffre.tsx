"use client";

import { useEffect, useId, useRef, useState, useTransition, type MouseEvent } from "react";
import type { ResultatAction } from "@/lib/circuit/decision";
import type { Delai } from "@/lib/format";
import { libelleModalite, urlBoamp } from "@/lib/format";
import type { OffreListee } from "@/lib/offres/lecture";
import { Bouton } from "./Bouton";
import { Champ } from "./Champ";
import { Pastille } from "./Pastille";
import { BoutonAction, useSignaler } from "./ZoneAnnonce";

/** Actions déjà liées à l'offre ; absentes pour les comptes qui ne décident pas. */
export type ActionsOffre = {
  go?: () => Promise<ResultatAction>;
  noGo?: (phrase: string) => Promise<ResultatAction>;
  annulerGo?: () => Promise<ResultatAction>;
};

type Props = {
  offre: OffreListee;
  delai: Delai;
  dateLimiteCourte: string | null;
  aVerifier: boolean;
  /** Retenues : colonnes « Décidée par » et « le ». */
  decision?: { par: string; le: string };
  actions: ActionsOffre;
  nbColonnes: number;
};

/** Lieu affiché dans le tableau : « Toulouse, sur place », « À distance »… */
function lieu(o: OffreListee): string {
  const ic = o.infosCles;
  if (!ic) return "Non précisé";
  const modalite = ic.modalite === "non_precise" ? null : libelleModalite(ic.modalite);
  if (ic.lieu && modalite) return `${ic.lieu}, ${modalite}`;
  if (ic.lieu) return ic.lieu;
  if (modalite) return modalite.charAt(0).toUpperCase() + modalite.slice(1);
  return "Non précisé";
}

const INTERACTIFS = "a, button, input, textarea, select, label";

export function LigneOffre({ offre, delai, dateLimiteCourte, aVerifier, decision, actions, nbColonnes }: Props) {
  const [ouverte, setOuverte] = useState(false);
  const idDetail = useId();

  const basculer = () => setOuverte((o) => !o);
  const surClicLigne = (e: MouseEvent<HTMLTableRowElement>) => {
    // Un clic sur un lien ou un bouton de la ligne fait son propre travail.
    if ((e.target as HTMLElement).closest(INTERACTIFS)) return;
    if (window.getSelection()?.toString()) return; // sélection de texte, pas un clic
    basculer();
  };

  return (
    <>
      <tr className={`ligne-ouvrable ${ouverte ? "ligne-ouverte" : ""}`} onClick={surClicLigne}>
        <td>
          <button
            type="button"
            aria-expanded={ouverte}
            aria-controls={idDetail}
            onClick={basculer}
            className="group flex w-full items-start gap-2 rounded text-left"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className={`mt-[3px] h-3.5 w-3.5 flex-none text-encre/60 transition-transform motion-reduce:transition-none ${ouverte ? "rotate-90 text-violet" : ""}`}
            >
              <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="min-w-0">
              <span className="font-semibold leading-snug group-hover:text-violet">{offre.objet}</span>
              {(offre.modifiee || offre.reprise) && (
                <span className="ml-2 inline-flex gap-1.5 align-[1px]">
                  {offre.modifiee && <Badge>modifiée</Badge>}
                  {offre.reprise && <Badge>reprise</Badge>}
                </span>
              )}
              <span className="mt-0.5 block text-[13px] text-encre/65">{offre.client ?? "Client non précisé"}</span>
            </span>
          </button>
        </td>
        <td>
          <Pastille classement={offre.classement} />
        </td>
        <td data-libelle="Lieu">{lieu(offre)}</td>
        <td data-libelle="Date limite" className="cellule-date">
          <CelluleDate delai={delai} dateCourte={dateLimiteCourte} />
        </td>
        <td data-libelle="Confiance" className="cellule-confiance">
          {offre.confiance === null ? (
            <span className="text-encre/65">Non évaluée</span>
          ) : (
            <>
              <span className="tabular-nums">{offre.confiance} %</span>
              {aVerifier && <span className="block font-semibold text-violet">à vérifier</span>}
            </>
          )}
        </td>
        {decision && (
          <>
            <td data-libelle="Décidée par">{decision.par}</td>
            <td data-libelle="le" className="whitespace-nowrap">
              {decision.le}
            </td>
          </>
        )}
      </tr>
      {ouverte && (
        <tr className="ligne-detail">
          <td colSpan={nbColonnes} id={idDetail}>
            <Detail offre={offre} actions={actions} />
          </td>
        </tr>
      )}
    </>
  );
}

function Badge({ children }: { children: string }) {
  return (
    <span className="rounded border border-violet/40 px-1.5 text-[12px] font-medium leading-[18px] text-violet">{children}</span>
  );
}

function CelluleDate({ delai, dateCourte }: { delai: Delai; dateCourte: string | null }) {
  if (!dateCourte) return <span className="text-encre/65">{delai.libelle}</span>;
  const fort = delai.proche || delai.depasse;
  return (
    <>
      <span className={`whitespace-nowrap ${fort ? "font-semibold text-alerte" : ""}`}>{dateCourte}</span>
      <span className={`block whitespace-nowrap text-[13px] ${fort ? "font-semibold text-alerte" : "text-encre/65"}`}>
        {delai.libelle}
      </span>
    </>
  );
}

function Detail({ offre, actions }: { offre: OffreListee; actions: ActionsOffre }) {
  const ic = offre.infosCles;
  const infos: [string, string][] = [];
  if (ic?.lieu) infos.push(["Lieu", ic.lieu]);
  if (ic) infos.push(["Modalité", libelleModalite(ic.modalite).replace(/^./, (c) => c.toUpperCase())]);
  if (ic?.dureeMarche) infos.push(["Durée du marché", ic.dureeMarche]);
  if (ic?.montantEstime) infos.push(["Montant estimé", ic.montantEstime]);
  infos.push(["N° d'avis", offre.idweb]);

  return (
    <div className="detail-ouvert">
      <div className="grid gap-x-16 gap-y-6 md:grid-cols-[minmax(0,70ch)_240px]">
        <div className="flex max-w-[70ch] flex-col gap-4 text-[14.5px] leading-relaxed text-encre/90">
          {offre.avisIaDefavorable && (
            <p className="border-l-2 border-alerte pl-3 text-alerte">
              <span className="font-semibold">{"L'IA aurait écarté cette offre :"}</span> {offre.avisIaDefavorable}
            </p>
          )}
          {offre.resume ? (
            <p>{offre.resume}</p>
          ) : (
            <p className="text-encre/65">{"Pas de résumé : l'IA n'a pas analysé cette offre. Lisez l'avis sur le BOAMP."}</p>
          )}
          {offre.classement === "peut_apprendre" && offre.argumentaire && (
            <div>
              <h2 className="text-[13.5px] font-semibold text-encre">Ce que FrenchFlair y apprendrait</h2>
              <p>{offre.argumentaire}</p>
            </div>
          )}
          {offre.motsTrouves.length > 0 && (
            <p className="text-[13.5px] text-encre/70">
              <span className="font-semibold text-encre">Mots-clés trouvés : </span>
              {offre.motsTrouves.join(", ")}
            </p>
          )}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 self-start text-[13.5px] md:grid-cols-1 md:gap-y-0">
          {infos.map(([terme, valeur]) => (
            <div key={terme} className="contents md:mb-2.5 md:block">
              <dt className="text-encre/65">{terme}</dt>
              <dd className="font-medium">{valeur}</dd>
            </div>
          ))}
        </dl>
      </div>
      <Commandes offre={offre} actions={actions} />
    </div>
  );
}

/** Lien vers l'avis, construit à partir du numéro (jamais d'après l'adresse reçue de l'API). */
function LienBoamp({ idweb }: { idweb: string }) {
  return (
    <a
      href={urlBoamp(idweb)}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded py-2.5 text-sm font-medium text-violet underline underline-offset-4 hover:no-underline"
    >
      {"Voir l'avis sur le BOAMP"}
      <span className="sr-only">{" (s'ouvre dans un nouvel onglet)"}</span>
    </a>
  );
}

function Commandes({ offre, actions }: { offre: OffreListee; actions: ActionsOffre }) {
  const signaler = useSignaler();
  const [noGoOuvert, setNoGoOuvert] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [enCours, demarrer] = useTransition();
  const champ = useRef<HTMLTextAreaElement>(null);
  const boutonNoGo = useRef<HTMLButtonElement>(null);
  const idChamp = useId();
  const refermeParAnnuler = useRef(false);
  // Fin des noms accessibles : chaque bouton nomme l'offre qu'il vise.
  const cible = `l'offre ${offre.idweb}${offre.client ? `, ${offre.client}` : ""}`;

  useEffect(() => {
    if (noGoOuvert) champ.current?.focus();
    else if (refermeParAnnuler.current) {
      refermeParAnnuler.current = false;
      boutonNoGo.current?.focus();
    }
  }, [noGoOuvert]);

  const annulerNoGo = () => {
    refermeParAnnuler.current = true;
    setNoGoOuvert(false);
    setPhrase("");
  };

  const confirmerNoGo = () => {
    const noGo = actions.noGo;
    if (!noGo || enCours) return;
    demarrer(async () => {
      const r = await noGo(phrase);
      signaler(r);
      if (!r.ok) champ.current?.focus();
    });
  };

  if (noGoOuvert && actions.noGo) {
    return (
      <form
        className="mt-6 flex max-w-[560px] flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          confirmerNoGo();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !enCours) annulerNoGo();
        }}
      >
        <Champ
          ref={champ}
          id={idChamp}
          libelle="Pourquoi ? Une phrase suffit."
          aide="Appao en tire une règle pour écarter d'elles-mêmes les offres semblables."
          rows={2}
          maxLength={300}
          value={phrase}
          onChange={(e) => setPhrase(e.target.value)}
          readOnly={enCours}
        />
        <div className="flex flex-wrap items-center gap-3">
          {/* aria-disabled plutôt que disabled : le focus reste sur le bouton pendant l'enregistrement. */}
          <Bouton type="submit" aria-disabled={enCours || undefined} aria-busy={enCours || undefined}>
            {enCours ? "Enregistrement du NO-GO…" : "Confirmer le NO-GO"}
            <span className="sr-only"> pour {cible}</span>
          </Bouton>
          <Bouton variante="lien" onClick={() => !enCours && annulerNoGo()} aria-disabled={enCours || undefined}>
            Annuler
          </Bouton>
          <span className="sm:ml-3">
            <LienBoamp idweb={offre.idweb} />
          </span>
        </div>
      </form>
    );
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
      {actions.go && <BoutonAction action={actions.go} libelle="GO" complement={`pour ${cible}`} variante="plein" />}
      {actions.noGo && (
        <Bouton ref={boutonNoGo} variante="contour" onClick={() => setNoGoOuvert(true)}>
          NO-GO<span className="sr-only"> pour {cible}</span>
        </Bouton>
      )}
      {actions.annulerGo && <BoutonAction action={actions.annulerGo} libelle="Annuler le GO" complement={`de ${cible}`} />}
      <span className={actions.go || actions.noGo || actions.annulerGo ? "sm:ml-3" : ""}>
        <LienBoamp idweb={offre.idweb} />
      </span>
    </div>
  );
}
