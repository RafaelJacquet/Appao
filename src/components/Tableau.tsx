import type { ReactNode } from "react";

/** `masque` : libellé lu par les lecteurs d'écran seulement (colonne de boutons). */
export type Colonne = { libelle: string; largeur?: string; masque?: boolean; droite?: boolean };

type Props = { colonnes: Colonne[]; legende: string; children: ReactNode };

/** Tableau « Registre » des offres. Les résultats d'action s'affichent dans la `ZoneAnnonce` de la page. */
export function Tableau({ colonnes, legende, children }: Props) {
  return (
    <table className="registre">
      <caption className="sr-only">{legende}</caption>
      <thead>
        <tr>
          {colonnes.map((c) => (
            <th key={c.libelle} scope="col" className={c.droite ? "cellule-nombre" : undefined} style={c.largeur ? { width: c.largeur } : undefined}>
              {c.masque ? <span className="sr-only">{c.libelle}</span> : c.libelle}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
