/** Formes des réponses structurées demandées à l'IA (sorties structurées de l'API Claude). */
import { z } from "zod";

// Pas de bornes ni de longueurs dans les schémas : l'API ne les impose pas au modèle,
// et un dépassement ferait échouer la lecture entière. Les bornes sont appliquées après coup.

export const schemaTri = z.object({
  classement: z.enum(["peut_faire", "peut_apprendre", "ne_peut_pas"]),
  confiance: z.number(),
  resume: z.string(),
  infosCles: z.object({
    lieu: z.string().nullable(),
    modalite: z.enum(["sur_place", "a_distance", "mixte", "non_precise"]),
    dureeMarche: z.string().nullable(),
    montantEstime: z.string().nullable(),
  }),
  argumentaire: z.string().nullable(),
  raisonRefus: z.string().nullable(),
  regleId: z.number().nullable(),
});

export type ResultatTri = {
  classement: "peut_faire" | "peut_apprendre" | "ne_peut_pas";
  confiance: number; // 0–100
  resume: string;
  infosCles: {
    lieu: string | null;
    modalite: "sur_place" | "a_distance" | "mixte" | "non_precise";
    dureeMarche: string | null;
    montantEstime: string | null;
  };
  argumentaire: string | null; // présent si peut_apprendre
  raisonRefus: string | null; // présent si ne_peut_pas
  regleId: number | null; // règle apprise appliquée, sinon null
};

export const schemaRegle = z.object({
  regle: z.string().nullable(),
});
