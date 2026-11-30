"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ZONES = [
  { href: "/admin/collecte", libelle: "Collecte" },
  { href: "/admin/mots-cles", libelle: "Mots-clés" },
  { href: "/admin/fiche-contexte", libelle: "Fiche contexte" },
  { href: "/admin/comptes", libelle: "Comptes" },
] as const;

const VIDER = { href: "/admin/vider", libelle: "Vider les offres" };

function Lien({ href, libelle, actif }: { href: string; libelle: string; actif: boolean }) {
  return (
    <Link
      href={href}
      aria-current={actif ? "page" : undefined}
      className={`-mb-px inline-block border-b-2 py-2.5 ${
        actif ? "border-violet font-semibold text-violet" : "border-transparent text-encre/70 hover:border-encre/30 hover:text-encre"
      }`}
    >
      {libelle}
    </Link>
  );
}

/** Zones de l'administration ; « Vider les offres » est tenu à l'écart des autres. */
export function SousNavigation() {
  const chemin = usePathname();
  return (
    <nav aria-label="Administration" className="mb-8 border-b border-encre/10">
      <ul className="flex flex-wrap gap-x-6 text-sm">
        {ZONES.map((z) => (
          <li key={z.href}>
            <Lien href={z.href} libelle={z.libelle} actif={chemin.startsWith(z.href)} />
          </li>
        ))}
        <li className="sm:ml-auto">
          <Lien href={VIDER.href} libelle={VIDER.libelle} actif={chemin.startsWith(VIDER.href)} />
        </li>
      </ul>
    </nav>
  );
}
