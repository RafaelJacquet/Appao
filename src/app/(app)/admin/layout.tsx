import { exigerRole } from "@/lib/auth/garde";
import { SousNavigation } from "./SousNavigation";

/** Administration : réservée à l'administrateur ; chaque action serveur refait la vérification. */
export default async function LayoutAdministration({ children }: LayoutProps<"/admin">) {
  await exigerRole("administrateur");
  return (
    <>
      <SousNavigation />
      {children}
    </>
  );
}
