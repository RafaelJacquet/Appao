import type { Metadata } from "next";
import { Tableau, type Colonne } from "@/components/Tableau";
import { ZoneAnnonce } from "@/components/ZoneAnnonce";
import { lireComptes } from "@/lib/admin/comptes";
import { exigerRole } from "@/lib/auth/garde";
import { clientAdmin } from "@/lib/supabase/admin";
import { CreationCompte, LigneCompte } from "./Comptes";

export const metadata: Metadata = { title: "Comptes – Appao" };

export default async function PageComptes() {
  const moi = await exigerRole("administrateur");
  const comptes = await lireComptes(clientAdmin());
  const actifs = comptes.filter((c) => c.actif).length;

  const colonnes: Colonne[] = [
    { libelle: "Nom" },
    { libelle: "Rôle", largeur: "300px" },
    { libelle: "État", largeur: "110px" },
    { libelle: "Action", largeur: "140px", masque: true },
  ];

  const entete = (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Comptes</h1>
      <p className="mb-6 mt-1 max-w-[70ch] text-sm text-encre/65">
        {`${actifs} ${actifs > 1 ? "comptes actifs" : "compte actif"} sur ${comptes.length}. Pas d'inscription libre : chaque compte est créé ici. L'administrateur fait tout ; le validateur décide GO ou NO-GO ; le lecteur consulte. Un compte désactivé perd aussitôt tout accès.`}
      </p>
    </>
  );

  return (
    <ZoneAnnonce entete={entete}>
      <Tableau colonnes={colonnes} legende="Comptes d'Appao, par nom">
        {comptes.map((c) => (
          <LigneCompte key={`${c.id}:${c.role}:${c.actif}`} compte={c} soiMeme={c.id === moi.id} />
        ))}
      </Tableau>
      <CreationCompte />
    </ZoneAnnonce>
  );
}
