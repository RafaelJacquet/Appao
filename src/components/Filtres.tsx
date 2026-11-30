import Link from "next/link";

export type Filtre = { href: string; libelle: string; actif: boolean };

/** Filtres d'une liste, portés par l'adresse de la page (lien partageable, retour arrière). */
export function Filtres({ filtres, libelle }: { filtres: Filtre[]; libelle: string }) {
  return (
    <nav aria-label={libelle} className="mb-4">
      <ul className="flex flex-wrap gap-2">
        {filtres.map((f) => (
          <li key={f.href}>
            <Link
              href={f.href}
              aria-current={f.actif ? "page" : undefined}
              className={`inline-block rounded-[7px] px-3 py-1.5 text-[13.5px] ${
                f.actif ? "bg-encre font-medium text-white" : "bg-violet/[0.06] text-encre/80 hover:bg-violet/10 hover:text-encre"
              }`}
            >
              {f.libelle}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
