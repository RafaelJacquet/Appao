"use client";

import { useId, useState, useTransition } from "react";
import { Bouton } from "@/components/Bouton";
import { Saisie } from "@/components/Saisie";
import { BoutonAction, useSignaler } from "@/components/ZoneAnnonce";
import type { Compte } from "@/lib/admin/comptes";
import { MOT_DE_PASSE_MIN } from "@/lib/admin/constantes";
import { LIBELLES_ROLE, type Role } from "@/lib/auth/droits";
import { actionBasculerCompte, actionChangerRole, actionCreerCompte } from "./actions";

const ROLES = (["administrateur", "validateur", "lecteur"] as const).map((valeur) => ({ valeur, libelle: LIBELLES_ROLE[valeur] }));

const SELECT =
  "rounded-lg border border-encre/30 bg-fond px-3 py-2 text-[15px] text-encre outline-none focus:border-violet focus:ring-2 focus:ring-violet/20 disabled:opacity-60";


/** Un compte : rôle modifiable, désactivation. Son propre compte n'a ni l'un ni l'autre. */
export function LigneCompte({ compte: c, soiMeme }: { compte: Compte; soiMeme: boolean }) {
  const signaler = useSignaler();
  const [role, setRole] = useState<Role>(c.role);
  const [enCours, demarrer] = useTransition();
  const id = useId();

  return (
    <tr className="ligne-simple">
      <td>
        <span className={`font-semibold ${c.actif ? "" : "text-encre/65"}`}>{c.nom}</span>
        {soiMeme && <span className="ml-2 text-[13px] font-medium text-violet">vous</span>}
        <span className="mt-0.5 block break-all text-[13px] text-encre/65">{c.email}</span>
      </td>
      <td data-libelle="Rôle">
        {soiMeme ? (
          <>
            <span>{LIBELLES_ROLE[c.role]}</span>
            <span className="mt-0.5 block text-[13px] text-encre/65">
              {"Vous ne pouvez ni vous retirer ce rôle ni désactiver votre propre compte."}
            </span>
          </>
        ) : (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (enCours || role === c.role) return;
              demarrer(async () => {
                const r = await actionChangerRole(c.id, role);
                signaler(r);
                if (!r.ok) setRole(c.role);
              });
            }}
          >
            <label htmlFor={id} className="sr-only">
              Rôle de {c.nom}
            </label>
            <select id={id} className={SELECT} value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={enCours}>
              {ROLES.map((r) => (
                <option key={r.valeur} value={r.valeur}>
                  {r.libelle}
                </option>
              ))}
            </select>
            {role !== c.role && (
              <Bouton type="submit" variante="plein" className="px-4" aria-disabled={enCours || undefined} aria-busy={enCours || undefined}>
                {enCours ? "En cours…" : "Changer"}
                <span className="sr-only"> le rôle de {c.nom}</span>
              </Bouton>
            )}
          </form>
        )}
      </td>
      <td data-libelle="État">{c.actif ? "Actif" : <span className="font-medium text-alerte">Désactivé</span>}</td>
      <td className="cellule-action text-right">
        {!soiMeme && (
          <BoutonAction
            action={actionBasculerCompte.bind(null, c.id)}
            libelle={c.actif ? "Désactiver" : "Réactiver"}
            complement={`le compte de ${c.nom}`}
          />
        )}
      </td>
    </tr>
  );
}

/** Formulaire de création : nom, adresse, rôle, mot de passe initial (12 caractères au moins). */
export function CreationCompte() {
  const signaler = useSignaler();
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("validateur");
  const [motDePasse, setMotDePasse] = useState("");
  const [enCours, demarrer] = useTransition();
  const id = useId();

  return (
    <section aria-labelledby={`${id}-titre`} className="mt-12 max-w-[560px]">
      <h2 id={`${id}-titre`} className="mb-4 text-lg font-semibold tracking-tight">
        Créer un compte
      </h2>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (enCours) return;
          demarrer(async () => {
            const r = await actionCreerCompte({ email, nom, role, motDePasse });
            signaler(r);
            if (r.ok) {
              setNom("");
              setEmail("");
              setMotDePasse("");
              setRole("validateur");
            }
          });
        }}
      >
        <Saisie id={`${id}-nom`} libelle="Nom" value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={100} autoComplete="off" />
        <Saisie
          id={`${id}-email`}
          type="email"
          libelle="Adresse e-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="off"
          spellCheck={false}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-role`} className="text-sm font-semibold">
            Rôle
          </label>
          <select id={`${id}-role`} className={`${SELECT} w-full`} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r.valeur} value={r.valeur}>
                {r.libelle}
              </option>
            ))}
          </select>
        </div>
        <Saisie
          id={`${id}-mdp`}
          type="text"
          libelle="Mot de passe initial"
          aide={`${MOT_DE_PASSE_MIN} caractères au moins. Transmettez-le à la personne par un moyen sûr.`}
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
          required
          minLength={MOT_DE_PASSE_MIN}
          autoComplete="new-password"
          spellCheck={false}
        />
        <div>
          <Bouton type="submit" aria-disabled={enCours || undefined} aria-busy={enCours || undefined}>
            {enCours ? "Création…" : "Créer le compte"}
          </Bouton>
        </div>
      </form>
    </section>
  );
}
