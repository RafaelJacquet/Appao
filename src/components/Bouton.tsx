import type { ButtonHTMLAttributes, Ref } from "react";

type Variante = "plein" | "contour" | "lien";

const STYLES: Record<Variante, string> = {
  plein:
    "rounded-lg bg-violet px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet/90 disabled:opacity-60 aria-disabled:cursor-wait aria-disabled:opacity-60",
  contour:
    "rounded-lg border border-encre/30 bg-fond px-5 py-[9px] text-sm font-semibold text-encre hover:border-violet hover:text-violet disabled:opacity-60 aria-disabled:cursor-wait aria-disabled:opacity-60",
  lien: "rounded px-1 py-2.5 text-sm font-medium text-violet underline-offset-4 hover:underline disabled:opacity-60 aria-disabled:cursor-wait aria-disabled:opacity-60",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; ref?: Ref<HTMLButtonElement> };

/** Bouton d'Appao : « plein » pour l'action principale, « contour » pour l'alternative, « lien » pour l'abandon. */
export function Bouton({ variante = "plein", className = "", type = "button", ...props }: Props) {
  return <button type={type} className={`${STYLES[variante]} ${className}`} {...props} />;
}
