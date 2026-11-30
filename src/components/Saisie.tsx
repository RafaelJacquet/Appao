import type { InputHTMLAttributes, Ref } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  libelle: string;
  aide?: string;
  ref?: Ref<HTMLInputElement>;
};

/** Champ d'une ligne avec son libellé, et une aide facultative reliée par `aria-describedby` (pendant de `Champ`). */
export function Saisie({ id, libelle, aide, className = "", ...props }: Props) {
  const idAide = aide ? `${id}-aide` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {libelle}
      </label>
      <input
        id={id}
        aria-describedby={idAide}
        className={`w-full rounded-lg border border-encre/30 bg-fond px-3 py-2 text-[15px] leading-snug text-encre outline-none focus:border-violet focus:ring-2 focus:ring-violet/20 ${className}`}
        {...props}
      />
      {aide && (
        <p id={idAide} className="text-[13px] text-encre/65">
          {aide}
        </p>
      )}
    </div>
  );
}
