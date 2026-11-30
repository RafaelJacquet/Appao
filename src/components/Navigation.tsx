"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { deconnecter } from "@/app/connexion/actions";
import type { EntreeDeNavigation } from "@/lib/auth/droits";

type Props = { entrees: EntreeDeNavigation[]; nom: string };

// Une entrée est active sur sa page et ses sous-pages (Administration couvre tout `/admin`).
const premierSegment = (chemin: string) => chemin.split("/")[1] ?? "";

export function Navigation({ entrees, nom }: Props) {
  const chemin = usePathname();

  return (
    <header className="border-b border-encre/10 bg-fond">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4 sm:px-8">
        <Link href="/a-decider" className="text-[17px] font-bold tracking-tight">
          Appao
        </Link>
        <nav aria-label="Navigation principale">
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {entrees.map((entree) => {
              const actif = premierSegment(chemin) === premierSegment(entree.href);
              return (
                <li key={entree.href}>
                  <Link
                    href={entree.href}
                    aria-current={actif ? "page" : undefined}
                    className={actif ? "font-semibold text-violet" : "text-encre/60 hover:text-encre"}
                  >
                    {entree.libelle}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-5 text-[13px]">
          <span className="text-encre/60">{nom}</span>
          <form action={deconnecter}>
            <button type="submit" className="font-medium text-violet hover:underline">
              Se déconnecter
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
