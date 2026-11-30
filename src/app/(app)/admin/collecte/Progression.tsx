"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Bouton } from "@/components/Bouton";
import { Message } from "@/components/Message";
import { detailCout, dureeLisible, phraseBilan, phraseCout, phraseProgression, phrasesBilan, type EtatCollecte } from "@/lib/admin/phrases-collecte";
import type { ResultatAction } from "@/lib/circuit/decision";
import { actionLancerCollecte } from "./actions";

const INTERVALLE_MS = 2000;
/** Échecs de lecture d'affilée avant de prévenir (la lecture continue). */
const ECHECS_AVANT_ALERTE = 5;

const heure = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", minute: "2-digit", hourCycle: "h23" });
const heureLisible = (iso: string) => heure.format(new Date(iso)).replace(":", "h");

/**
 * Bouton « Collecter les 300 derniers avis » et suivi de la collecte en cours : la table `collectes`
 * est relue toutes les 2 secondes jusqu'à la fin, puis le bilan (ou l'erreur) reste affiché.
 * `initiale` : collecte en cours au chargement de la page (la progression reprend après un rechargement).
 */
export function Progression({ initiale }: { initiale: EtatCollecte | null }) {
  const router = useRouter();
  const [etat, setEtat] = useState<EtatCollecte | null>(initiale);
  const [suivie, setSuivie] = useState<number | null>(initiale?.id ?? null);
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  const [injoignable, setInjoignable] = useState(false);
  const [lancement, demarrer] = useTransition();
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (suivie === null) return;
    let arrete = false;
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    let echecs = 0;

    const lire = async () => {
      try {
        const reponse = await fetch(`/admin/collecte/etat?id=${suivie}`, { cache: "no-store" });
        if (arrete) return;
        if (reponse.status === 404) {
          // Collecte effacée entre-temps (vidage des offres) : plus rien à suivre.
          setSuivie(null);
          setEtat(null);
          setResultat({ ok: false, message: "La collecte suivie n'existe plus (les offres ont été vidées)." });
          return;
        }
        if (!reponse.ok || !reponse.headers.get("content-type")?.includes("application/json")) throw new Error(String(reponse.status));
        const lu = (await reponse.json()) as EtatCollecte;
        if (arrete) return;
        echecs = 0;
        setInjoignable(false);
        setEtat(lu);
        if (lu.statut !== "en_cours") {
          setSuivie(null);
          router.refresh(); // historique à jour
          return;
        }
      } catch {
        if (arrete) return;
        echecs++;
        if (echecs >= ECHECS_AVANT_ALERTE) setInjoignable(true);
      }
      minuteur = setTimeout(lire, INTERVALLE_MS);
    };

    minuteur = setTimeout(lire, INTERVALLE_MS);
    return () => {
      arrete = true;
      clearTimeout(minuteur);
    };
  }, [suivie, router]);

  // À la fin, le bilan prend le focus : il remplace la progression que l'on suivait.
  const termine = etat !== null && etat.statut !== "en_cours";
  useEffect(() => {
    if (termine && suivie === null) fin.current?.focus();
  }, [termine, suivie]);

  const enCours = suivie !== null;

  const lancer = () => {
    if (enCours || lancement) return;
    demarrer(async () => {
      const r = await actionLancerCollecte();
      setResultat(r.ok ? null : r);
      if (r.ok && r.idCollecte) {
        setEtat({
          id: r.idCollecte,
          statut: "en_cours",
          declencheur: "manuel",
          debut: new Date().toISOString(),
          fin: null,
          nbRecus: 0,
          nbNouveaux: 0,
          nbEcartesMots: 0,
          nbEcartesIa: 0,
          nbRetenus: 0,
          nbEnAttente: 0,
          nbRectificatifs: 0,
          erreur: null,
          avertissement: null,
          iaAppels: 0,
          iaJetonsEntree: 0,
          iaJetonsSortie: 0,
          iaJetonsCacheLus: 0,
          iaJetonsCacheEcrits: 0,
          coutUsd: 0,
          coutPartiel: false,
        });
        setSuivie(r.idCollecte);
      }
    });
  };

  return (
    <section aria-label="Collecte manuelle" className="max-w-[70ch]">
      <Bouton
        onClick={lancer}
        disabled={enCours}
        aria-disabled={lancement || undefined}
        aria-busy={lancement || undefined}
        className="disabled:cursor-not-allowed"
      >
        {lancement ? "Lancement…" : enCours ? "Collecte en cours…" : "Collecter les 300 derniers avis"}
      </Bouton>

      <div className="mt-5">
        <Message resultat={resultat} />
      </div>

      {etat?.statut === "en_cours" && (
        <div className="border-l-2 border-violet py-1 pl-4">
          <p className="text-sm font-semibold text-violet">
            {etat.declencheur === "auto" ? "Collecte automatique en cours" : "Collecte en cours"}, lancée à {heureLisible(etat.debut)}.
          </p>
          {/* Pas de région annoncée ici : la phrase change toutes les quelques secondes. Le bilan, lui, est annoncé. */}
          <p className="mt-1 text-[15px] tabular-nums">{phraseProgression(etat)}</p>
          {/* Le coût n'avance qu'avec le tri par l'IA, qui suit la lecture des avis. */}
          {etat.nbRecus > 0 && (
            <p className="mt-1 text-[15px] tabular-nums" title={detailCout(etat)}>
              {phraseCout(etat)}
            </p>
          )}
          <p className="mt-1 text-[13px] text-encre/65">
            {"Vous pouvez quitter la page : la collecte continue, et sa progression reprend à votre retour."}
          </p>
          {injoignable && (
            <p className="mt-2 text-[13px] font-medium text-alerte">{"La progression ne répond plus. Elle reprendra d'elle-même ; sinon, rechargez la page."}</p>
          )}
        </div>
      )}

      <div ref={fin} tabIndex={-1} role="status" className="outline-none">
        {termine && <Bilan etat={etat} />}
      </div>
    </section>
  );
}

function Bilan({ etat }: { etat: EtatCollecte }) {
  const duree = dureeLisible(etat.debut, etat.fin);
  if (etat.statut === "echouee") {
    return (
      <div className="border-l-2 border-alerte py-1 pl-4">
        <p className="text-sm font-semibold text-alerte">La collecte a échoué{duree ? ` après ${duree}` : ""}.</p>
        <p className="mt-1 text-[15px] text-alerte">{etat.erreur ?? "Cause inconnue."}</p>
        {etat.nbRecus > 0 && <p className="mt-1 text-[13px] text-encre/65">{`Avant l'arrêt : ${phraseBilan(etat)}`}</p>}
        {etat.iaAppels > 0 && (
          <p className="mt-1 text-[13px] tabular-nums text-encre/65" title={detailCout(etat)}>
            {phraseCout(etat)}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="border-l-2 border-violet py-1 pl-4">
      <p className="text-sm font-semibold text-violet">Collecte terminée{duree ? ` en ${duree}` : ""}.</p>
      {phrasesBilan(etat).map((phrase) => (
        <p key={phrase} className="mt-1 text-[15px]">
          {phrase}
        </p>
      ))}
      <p className="mt-1 text-[15px] tabular-nums" title={detailCout(etat)}>
        {phraseCout(etat)}
      </p>
      {etat.avertissement && <p className="mt-1 text-[13px] font-medium text-alerte">{etat.avertissement}</p>}
    </div>
  );
}
