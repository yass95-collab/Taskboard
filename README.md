# Taskboard
Projet DevSecOps Yassine Vadim Yvan

## Démarrage local avec Docker Compose

Prérequis : Docker avec le plugin Compose.

1. Copiez `.env.example` vers `.env` et remplacez `DB_PASSWORD` par une valeur
   réservée à votre environnement local. Le mot de passe de l'exemple est
   fictif et ne doit pas être utilisé en production.
2. À la racine du dépôt, lancez `docker compose up --build`.
3. Ouvrez <http://localhost:3000>. L'interface est disponible quand la base
   est prête.

Compose construit l'image `taskboard-web:1.0.0` depuis `app/`, initialise
PostgreSQL avec `db/init.sql` sur un volume persistant et n'expose que
l'application sur le port 3000. Les paramètres de connexion de l'application
respectent le contrat `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
et `APP_PORT`. Pour arrêter les conteneurs sans supprimer les données, utilisez
`docker compose down`. La commande `docker compose down -v` supprime aussi le
volume PostgreSQL et toutes les tâches enregistrées.

### Contrat de l'image pour Kubernetes

L'image à utiliser est `taskboard-web:1.0.0` (port conteneur 3000). Elle démarre
avec `node src/server.js`, tourne sous l'utilisateur non-root `node` et attend
les six variables d'environnement ci-dessus. Dans Kubernetes, configurez
`DB_HOST=db`, le port PostgreSQL `5432`, et fournissez le mot de passe via un
Secret plutôt que dans un manifeste versionné. `/healthz` est indépendant de la
base pour la liveness ; `/readyz` vérifie la connexion PostgreSQL pour la
readiness. Le StatefulSet PostgreSQL utilise également `pg_isready` comme
readiness probe : le Pod n'est déclaré prêt que lorsque la base accepte les
connexions. Pour un cluster local, construisez l'image avec
`docker build -t taskboard-web:1.0.0 ./app` puis chargez-la dans le cluster
(par exemple avec `minikube image load taskboard-web:1.0.0`).

## Intégration continue

Le workflow `.github/workflows/ci.yml` s'exécute à chaque push, pull request et
déclenchement manuel. Il installe les dépendances Node.js, lance les tests
Node.js et Python, puis construit l'image Docker `taskboard-web:ci` sans la
publier. Il ne nécessite aucun secret.

## Revue IA des pull requests

À l'ouverture ou à la réouverture d'une pull request, puis à chaque nouveau
commit poussé sur celle-ci, GitHub Actions demande une revue du diff à Gemini
et publie le résultat comme commentaire de revue sur la PR en mentionnant son
auteur. Une nouvelle revue est publiée à chaque déclenchement.
À l'ouverture ou à la réouverture, le workflow demande aussi une revue aux
autres membres de l'équipe (`yass95-collab`, `vadimbrsn`, `Yvan134`) en excluant
l'auteur de la PR ; cette demande n'est pas répétée à chaque nouveau commit.
Les commentaires de revue sont rédigés en anglais.

Pour activer l'intégration :

1. Créez une clé API dans [Google AI Studio](https://aistudio.google.com/apikey).
2. Ajoutez-la dans **Settings > Secrets and variables > Actions** sous le nom
   `GEMINI_API_KEY`.
3. (Facultatif) Ajoutez une variable Actions nommée `GEMINI_MODEL` pour choisir
   le modèle. La valeur par défaut est `gemini-3.8-flash`. Pour essayer une
   alternative Flash-Lite, utilisez `gemini-3.5-flash-lite`.
4. Vérifiez que les GitHub Actions sont autorisées à créer des revues de PR
   dans les paramètres du dépôt.

Le modèle par défaut est `gemini-3.8-flash`. Les erreurs temporaires de l'API
(408, 429, 5xx et erreurs réseau) déclenchent jusqu'à quatre nouvelles
tentatives avec délai exponentiel (1, 2, 4, 8 secondes) et jitter, plafonné à
60 secondes. Les erreurs client comme 400 ou 403 ne sont pas réessayées. La
revue limite sa réponse à 2048 tokens pour réduire le travail de génération.

Le workflow utilise `pull_request_target` pour fonctionner aussi sur les PR
provenant de forks ; il récupère uniquement le script de la branche de base et
analyse le diff via l'API GitHub, sans exécuter le code de la PR. Le diff est
transmis à Google Gemini pour analyse. Le titre et la description de la PR sont
également transmis comme contexte non fiable. Les exigences du projet résumées
à partir du PDF fourni sont dans
[docs/project-review-guidelines.md](docs/project-review-guidelines.md). Ce
fichier est chargé depuis la branche de base comme consignes de revue. La revue
ne lit toujours pas l'intégralité du code du dépôt.
