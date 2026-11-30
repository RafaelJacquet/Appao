import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Cookie de session posé par @supabase/ssr : `sb-<ref>-auth-token`, éventuellement découpé (`.0`, `.1`…).
const COOKIE_DE_SESSION = /^sb-.+-auth-token(\.\d+)?$/;

/**
 * Pré-filtrage optimiste : sans cookie de session Supabase, toute page hors `/connexion`
 * renvoie vers `/connexion`. La vraie garde reste `exigerUtilisateur` côté serveur.
 * Avec un cookie, la session est rafraîchie ici (seul endroit où les composants serveur
 * ne peuvent pas réécrire les cookies), pour éviter les déconnexions à l'expiration du jeton.
 */
export async function proxy(requete: NextRequest) {
  if (requete.nextUrl.pathname === "/connexion") return NextResponse.next();

  const aUneSession = requete.cookies.getAll().some((cookie) => COOKIE_DE_SESSION.test(cookie.name));
  if (!aUneSession) return NextResponse.redirect(new URL("/connexion", requete.url));

  let reponse = NextResponse.next({ request: requete });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => requete.cookies.getAll(),
        setAll: (aEcrire, entetes) => {
          for (const { name, value } of aEcrire) requete.cookies.set(name, value);
          reponse = NextResponse.next({ request: requete });
          for (const { name, value, options } of aEcrire) reponse.cookies.set(name, value, options);
          for (const [cle, valeur] of Object.entries(entetes ?? {})) reponse.headers.set(cle, valeur);
        },
      },
    },
  );
  await supabase.auth.getClaims();
  return reponse;
}

export const config = {
  // Ni les fichiers de Next, ni les images et icônes statiques.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
