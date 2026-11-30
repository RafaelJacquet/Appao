import { Navigation } from "@/components/Navigation";
import { entreesDeNavigation } from "@/lib/auth/droits";
import { exigerUtilisateur } from "@/lib/auth/garde";

export default async function LayoutApplication({ children }: LayoutProps<"/">) {
  const utilisateur = await exigerUtilisateur();

  return (
    <>
      <Navigation entrees={entreesDeNavigation(utilisateur.role)} nom={utilisateur.nom} />
      <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
    </>
  );
}
