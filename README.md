# Appao

Appao est l'outil interne de veille des appels d'offres de FrenchFlair. Il collecte les avis de marché publiés au BOAMP, écarte le bruit par une liste de mots-clés, fait classer le reste par l'IA (Claude) en « peut faire », « peut apprendre » ou « ne peut pas », puis laisse les experts décider GO ou NO-GO. Chaque NO-GO justifié devient une règle que l'IA applique aux tris suivants.

La version 1 tourne uniquement en local, sur le poste du développeur. Il n'y a aucun déploiement.

## Prérequis

- **Node.js 24** : vérifiez avec `node --version`.
- **Docker**, démarré : la base de données Supabase locale tourne dans des conteneurs Docker. Vérifiez avec `docker --version`.
- Une **clé d'API Claude** (Anthropic) pour le tri par l'IA. Sans clé, Appao fonctionne mais s'arrête après le tri par mots-clés : les offres retenues attendent le tri.

La CLI Supabase n'a pas besoin d'être installée : elle fait partie des dépendances du projet et se lance par `npx supabase …`.

## Première installation

Lancez les commandes suivantes, dans l'ordre, depuis la racine du projet.

**1. Installer les dépendances.**

```bash
npm install
```

npm peut afficher un avertissement `allow-scripts` au sujet d'esbuild (script d'installation non autorisé). Sur le poste de développement, il n'a empêché ni les tests ni la construction.

**2. Démarrer Supabase en local.** Le premier démarrage télécharge les images Docker (plusieurs minutes), crée la base, applique les migrations de `supabase/migrations/` et charge `supabase/seed.sql` (la banque de mots-clés et le socle provisoire de la fiche contexte).

```bash
npx supabase start
```

**3. Créer le fichier de configuration.** Copiez le modèle, puis renseignez les clés.

```bash
cp .env.example .env.local
npx supabase status -o env
```

La seconde commande affiche les valeurs de Supabase local. Reportez-les dans `.env.local` :

| Dans `.env.local` | Valeur affichée par `npx supabase status -o env` |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `API_URL` (en local : `http://127.0.0.1:54321`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` |
| `SUPABASE_SERVICE_ROLE_KEY` | `SERVICE_ROLE_KEY` |

Collez votre clé d'API Claude dans `ANTHROPIC_API_KEY`. Le fichier `.env.local` contient des secrets : ne le partagez pas et ne le versionnez pas (il est déjà ignoré par `.gitignore`). La clé de service et la clé d'API ne sont lues que par le serveur ; elles n'arrivent jamais dans le navigateur.

**4. Créer le premier compte administrateur.** Il n'y a pas d'inscription libre : ce premier compte se crée en ligne de commande, les suivants depuis l'écran « Comptes ». Choisissez votre adresse, votre nom et un mot de passe d'au moins 12 caractères.

```bash
APPAO_ADMIN_EMAIL=vous@frenchflair.fr APPAO_ADMIN_MOT_DE_PASSE='un-mot-de-passe-solide' APPAO_ADMIN_NOM="Prénom Nom" npm run creer-admin
```

Le script répond « Compte administrateur créé pour … ». Si l'adresse existe déjà, il repasse le compte administrateur et actif sans toucher à son mot de passe.

**5. Lancer l'application.**

```bash
npm run dev
```

Pour l'utiliser au quotidien, préférez la version optimisée :

```bash
npm run build
npm start
```

Dans les deux cas, le terminal affiche « Collecte automatique planifiée à 7h et 19h (heure de Paris). » au démarrage.

**6. Ouvrir Appao** à l'adresse [http://localhost:3000](http://localhost:3000) et vous connecter avec le compte créé à l'étape 4.

Pour remplir l'outil tout de suite sans attendre 7h ou 19h : « Administration », puis « Collecte », puis « Collecter les 300 derniers avis ». La collecte prend moins d'une minute ; la page affiche sa progression puis son bilan.

## Les rôles

| Rôle | Ce qu'il peut faire |
|---|---|
| Administrateur | Tout : lancer une collecte, gérer les mots-clés, modifier la fiche contexte, créer et gérer les comptes, vider les offres. Il peut aussi décider GO ou NO-GO. |
| Validateur | Décider GO ou NO-GO, annuler un GO, reprendre une offre écartée par l'IA ou par un NO-GO, et tout consulter. |
| Lecteur | Tout consulter en lecture seule. Il ne voit ni les boutons de décision ni l'administration. |

L'administrateur crée les comptes dans « Administration », puis « Comptes », et transmet lui-même le mot de passe initial à la personne.

## Réglages

Les réglages se trouvent dans `.env.local`. Après une modification, arrêtez puis relancez l'application (`npm run dev`, ou `npm run build` puis `npm start`).

- `APPAO_MODELE_IA` : le modèle Claude utilisé pour le tri et pour tirer les règles des NO-GO. Valeur par défaut : `claude-opus-5-5`. Indiquez l'identifiant exact du modèle.
- `APPAO_SEUIL_CONFIANCE` : en dessous de ce niveau de confiance (de 0 à 100), une offre est signalée « à vérifier ». Valeur par défaut : `60`.
- `APPAO_PLANIFICATEUR` : mettez `0` pour couper la collecte automatique de 7h et 19h. Elle est active par défaut.
- `APPAO_DUREE_MAX_COLLECTE_MIN` : durée maximale d'une collecte, en minutes (valeur par défaut : `60`). Passé ce délai, plus rien n'est envoyé à l'IA : la collecte se termine normalement, les offres restantes attendent la collecte suivante, et le bilan l'indique (« Durée maximale atteinte : … »).
- `ANTHROPIC_API_KEY` : vide ou absente, le tri par l'IA est désactivé ; les offres gardées par les mots-clés attendent, et elles seront triées à la première collecte faite avec une clé.

Le coût affiché dans l'historique des collectes se calcule avec les tarifs de l'API Claude inscrits dans `src/lib/ia/tarifs.ts` (dollars par million de jetons, par modèle) : mettez-les à jour dans ce fichier quand ils changent, puis reconstruisez l'application. La table contient aussi les modèles de repli que l'API peut utiliser quand le modèle demandé refuse une requête (`claude-opus-5`, `claude-opus-4-8`, `claude-sonnet-5`) ; leur tarif de lecture de cache est estimé. Si une réponse vient d'un modèle absent de la table, le coût affiché est un minimum (« au moins 0,43 $ »).

Les autres réglages se font dans l'application, par l'administrateur :

- **La fiche contexte** (« Administration », puis « Fiche contexte ») : c'est ce que l'IA lit avant chaque avis. Le **socle livré est provisoire** : il a été rédigé à partir de la présentation du projet pour tester le circuit, et il est marqué « Socle provisoire » à l'écran. Remplacez-le par la présentation validée par FrenchFlair (ce qu'elle fait, ce qu'elle ne fait pas, ses contraintes). La même page liste les règles apprises, que vous pouvez modifier, désactiver ou supprimer.
- **Les mots-clés** (« Administration », puis « Mots-clés ») : un avis qui ne contient aucun mot de la banque est écarté sans passer par l'IA, et seul son numéro est conservé. Ajouter un mot plus tard ne fait pas revenir les avis déjà écartés : pour les retrier, il faut vider les offres puis relancer une collecte.

## Limites à connaître

- **La collecte automatique ne tourne que tant que l'application tourne** (`npm run dev` ou `npm start`). Si le poste est éteint ou l'application arrêtée à 7h ou 19h, la collecte n'a pas lieu. La collecte automatique suivante rattrape le retard : elle reprend tous les avis parus depuis le jour de la dernière collecte automatique réussie. Une collecte lancée à la main ne compte pas pour ce rattrapage, car elle ne lit que les 300 derniers avis. Si le retard dépasse ce que l'API du BOAMP laisse lire d'un coup (10 000 avis), la collecte se rabat sur les 300 derniers avis et l'écrit dans son bilan : « Trop d'avis à rattraper : seuls les 300 derniers ont été lus. »
- Le BOAMP ne publie que l'avis : le dossier de consultation (cahier des charges) reste sur la plateforme de l'acheteur, accessible par le lien « Voir l'avis sur le BOAMP ».
- Certains avis n'ont pas de date limite renseignée au BOAMP alors que leur texte en mentionne une. Appao ne peut pas les écarter comme expirés ; le résumé de l'IA le signale en général.

## Arrêter et reprendre

- Arrêter l'application : `Ctrl+C` dans le terminal où elle tourne (ou un `kill` simple du processus). Sans collecte en cours, l'application s'arrête en quelques secondes au plus, même avec des onglets ouverts. Si une collecte tourne, elle se termine d'abord (« Arrêt demandé : la collecte en cours se termine d'abord. ») ; un second `Ctrl+C` l'arrête tout de suite : elle est enregistrée en échec (« Collecte interrompue par l'arrêt du serveur. ») et la suivante peut être lancée sans attendre. Avec `npm run dev`, un seul `Ctrl+C` suffit à interrompre la collecte de cette façon.
- Arrêter Supabase (les données sont conservées) :

  ```bash
  npx supabase stop
  ```

- Reprendre plus tard : `npx supabase start`, puis `npm run dev` (ou `npm start` après `npm run build`).

## Sauvegarder la base locale

La base Supabase locale est le **seul exemplaire** des offres, des décisions, des règles apprises et des comptes : rien n'est copié ailleurs. Sauvegardez-la régulièrement, et toujours avant `npx supabase db reset` ou `npm run test:db`. Supabase doit tourner. La commande passe par le `pg_dump` du conteneur de la base, qui a la même version que le serveur :

```bash
docker exec supabase_db_Appao pg_dump -U postgres -d postgres --data-only --schema=public --schema=auth > sauvegarde-appao-$(date +%F).sql
```

Le fichier contient des données personnelles (comptes, mots de passe chiffrés) : rangez-le hors du projet, en lieu sûr. Pour sauvegarder seulement ce que `npm run test:db` et « Vider les offres » effacent, remplacez `--schema=public --schema=auth` par `--table=public.offres --table=public.offres_ecartees --table=public.regles_apprises --table=public.collectes` ; ces données se rechargent, une fois ces tables vides, par `docker exec -i supabase_db_Appao psql -U postgres -d postgres < fichier.sql`.

## Remettre à zéro

- **Vider les offres**, depuis « Administration », puis « Vider les offres » : efface les offres, les décisions, les offres écartées, les règles apprises et l'historique des collectes. Les comptes, les mots-clés et le socle sont conservés. Il faut taper `RÉINITIALISER` pour confirmer.
- **Tout recréer**, base comprise : `npx supabase db reset`. Cette commande efface aussi les comptes, les mots-clés modifiés et le socle modifié, puis recharge les migrations et `supabase/seed.sql`. Recréez ensuite l'administrateur avec `npm run creer-admin` (étape 4).

## Commandes de développement

| Commande | Rôle |
|---|---|
| `npm test` | Tests unitaires (Vitest). L'API du BOAMP et l'API Claude y sont simulées. |
| `APPAO_TESTS_DESTRUCTIFS=1 npm run test:db` | Tests d'intégration sur la base Supabase locale (Supabase doit tourner). **Attention : ces tests vident les offres, les offres écartées, les règles apprises et l'historique des collectes de votre base locale**, qui est aussi la base de l'application : sauvegardez-la d'abord (voir « Sauvegarder la base locale »). Les comptes, les mots-clés et le socle sont conservés. Sans `APPAO_TESTS_DESTRUCTIFS=1`, la commande refuse de démarrer et rappelle ce qu'elle effacerait. |
| `npm run lint` | Vérification du code par ESLint. |
| `npm run build` | Construction de la version optimisée. |
| `npm start` | Lancement de la version construite par `npm run build`. |
| `npm run creer-admin` | Création ou réactivation d'un compte administrateur (voir l'étape 4). |

`node scripts/semer-offres.mjs` remplit la base d'un **jeu de démonstration d'offres fictives** (offres à décider, retenues, écartées et une règle) pour regarder les écrans sans attendre une collecte. Ne le lancez pas sur une base utilisée pour de vrai : les offres fictives se mêleraient aux vraies.

Le studio de la base locale est accessible à l'adresse [http://127.0.0.1:54323](http://127.0.0.1:54323) tant que Supabase tourne.
