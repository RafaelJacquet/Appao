"use client"; // Les écrans d'erreur sont des composants client.

import { useEffect } from "react";
import { Bouton } from "@/components/Bouton";

export default function ErreurApplication({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Le détail reste dans la console du navigateur ; l'écran n'en montre rien.
    console.error(error);
  }, [error]);

  return (
    <div className="max-w-xl py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{"Cette page n'a pas pu s'afficher."}</h1>
      <p className="mb-6 mt-1 text-sm text-encre/65">
        {"Réessayez dans un instant. Si le problème continue, prévenez l'administrateur."}
      </p>
      <Bouton onClick={() => retry()}>Réessayer</Bouton>
    </div>
  );
}
