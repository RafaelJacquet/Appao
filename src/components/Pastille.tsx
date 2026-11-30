import type { ClassementOffre } from "@/lib/circuit/types";
import { libelleClassement } from "@/lib/format";

/** Classement d'une offre : pastille pleine pour « peut faire », contour pour « peut apprendre ». */
export function Pastille({ classement }: { classement: ClassementOffre | null }) {
  const style =
    classement === "peut_faire"
      ? "border-violet bg-violet text-white"
      : classement === "peut_apprendre"
        ? "border-violet text-violet"
        : "border-encre/30 text-encre/70";
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12.5px] font-semibold ${style}`}>
      {libelleClassement(classement)}
    </span>
  );
}
