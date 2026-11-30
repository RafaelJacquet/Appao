import type { NextRequest } from "next/server";
import { lireCollecte } from "@/lib/admin/collecte";
import { peutAdministrer } from "@/lib/auth/droits";
import { utilisateurCourant } from "@/lib/auth/garde";
import { clientAdmin } from "@/lib/supabase/admin";

const SANS_CACHE = { "Cache-Control": "no-store" };

/**
 * Progression d'une collecte (`?id=…`), interrogée toutes les 2 secondes par la page « Collecte ».
 * Point d'accès plutôt qu'action serveur : les actions d'une page passent l'une après l'autre,
 * et un suivi de plusieurs minutes ne doit pas bloquer les autres.
 */
export async function GET(requete: NextRequest) {
  const utilisateur = await utilisateurCourant();
  if (!utilisateur || !peutAdministrer(utilisateur.role)) {
    return Response.json({ message: "Réservé à l'administrateur." }, { status: 403, headers: SANS_CACHE });
  }
  const id = Number(requete.nextUrl.searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) {
    return Response.json({ message: "Numéro de collecte invalide." }, { status: 400, headers: SANS_CACHE });
  }
  try {
    const etat = await lireCollecte(clientAdmin(), id);
    if (!etat) return Response.json({ message: "Collecte introuvable." }, { status: 404, headers: SANS_CACHE });
    return Response.json(etat, { headers: SANS_CACHE });
  } catch (e) {
    console.error(`Progression de la collecte n° ${id} : lecture impossible.`, e);
    return Response.json({ message: "Lecture impossible." }, { status: 503, headers: SANS_CACHE });
  }
}
