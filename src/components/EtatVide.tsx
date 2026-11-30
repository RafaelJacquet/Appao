/** Écran vide : ce qui se passe, et ce qui vient ensuite. */
export function EtatVide({ titre, texte }: { titre: string; texte?: string }) {
  return (
    <div className="mt-6 border-t border-encre/10 py-14">
      <p className="text-[17px] font-semibold tracking-tight">{titre}</p>
      {texte && <p className="mt-1 text-sm text-encre/65">{texte}</p>}
    </div>
  );
}
