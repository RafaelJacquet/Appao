/**
 * Démarrage du serveur Next.js : prend en main l'arrêt du serveur (SIGTERM, SIGINT : voir `arret-serveur.ts`),
 * puis planifie les collectes automatiques de 7h et 19h (heure de Paris) et détruit la tâche planifiée à l'arrêt.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  try {
    // Avant le planificateur : l'arrêt reprend les gestionnaires de Next déjà posés, pas celui du planificateur.
    const { installerArretServeur } = await import("@/lib/arret-serveur");
    installerArretServeur({ proc: process, journal: (m) => console.log(m) });
  } catch (e) {
    // Le serveur démarre quand même : l'arrêt reste celui de Next.
    console.log(`Arrêt du serveur non pris en main : ${e instanceof Error ? e.message : "cause inconnue"}`);
  }

  try {
    const { config } = await import("@/lib/config");
    if (!config.planificateurActif) return;

    const cron = await import("node-cron");
    const { abonnerSignauxArret, demarrerPlanificateur } = await import("@/lib/planificateur");
    const { dependancesCollecte } = await import("@/lib/admin/collecte");
    const { lancerCollecte } = await import("@/lib/circuit/collecte");
    const { creerDepotSupabase } = await import("@/lib/circuit/depot-supabase");

    demarrerPlanificateur({
      planifier: (expr, fn, o) => {
        const tache = cron.schedule(expr, fn, o);
        return { arreter: () => tache.destroy() };
      },
      // Next ferme le serveur et quitte sur SIGTERM et SIGINT ; la tâche est détruite au même moment.
      surArret: (arreter) => abonnerSignauxArret(arreter, process),
      lancer: () =>
        lancerCollecte(
          { depot: creerDepotSupabase(), ...dependancesCollecte() },
          { declencheur: "auto", lancePar: null, mode: "depuis_derniere" },
        ),
      journal: (m) => console.log(m),
    });
  } catch (e) {
    // Le serveur démarre quand même : seule la planification est perdue.
    console.log(`Collecte automatique non planifiée : ${e instanceof Error ? e.message : "cause inconnue"}`);
  }
}
