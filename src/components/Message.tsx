import type { ResultatAction } from "@/lib/circuit/decision";

/**
 * Zone d'annonce du résultat d'une action, toujours présente (région `role="status"`) pour que
 * les lecteurs d'écran annoncent chaque nouveau message. Le texte vient tel quel du circuit.
 */
export function Message({ resultat }: { resultat: ResultatAction | null }) {
  return (
    <div role="status">
      {resultat && (
        <p
          className={`mb-5 border-l-2 py-1 pl-3 text-sm font-medium ${
            resultat.ok ? "border-violet text-violet" : "border-alerte text-alerte"
          }`}
        >
          {resultat.message}
        </p>
      )}
    </div>
  );
}
