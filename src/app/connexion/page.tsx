"use client";

import { useActionState } from "react";
import { connecter, type EtatConnexion } from "./actions";

const ETAT_INITIAL: EtatConnexion = { erreur: null };

const CHAMP =
  "w-full rounded-lg border border-encre/25 bg-fond px-3 py-2 text-[15px] text-encre outline-none focus:border-violet focus:ring-2 focus:ring-violet/20";

export default function PageConnexion() {
  const [etat, action, enCours] = useActionState(connecter, ETAT_INITIAL);

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm">
        <p className="mb-10 text-[17px] font-bold tracking-tight">Appao</p>
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">Connexion</h1>
        <p className="mb-8 text-sm text-encre/60">Connectez-vous avec votre e-mail et votre mot de passe.</p>

        <form action={action} className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-sm font-medium">
              E-mail
            </label>
            <input id="email" name="email" type="email" autoComplete="email" required className={CHAMP} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="mot_de_passe" className="text-sm font-medium">
              Mot de passe
            </label>
            <input
              id="mot_de_passe"
              name="mot_de_passe"
              type="password"
              autoComplete="current-password"
              required
              className={CHAMP}
            />
          </div>

          {etat.erreur && (
            <p role="alert" className="text-sm font-medium text-alerte">
              {etat.erreur}
            </p>
          )}

          <button
            type="submit"
            disabled={enCours}
            className="mt-1 rounded-lg bg-violet px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            Se connecter
          </button>
        </form>
      </div>
    </main>
  );
}
