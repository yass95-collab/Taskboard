# Taskboard

Projet DevSecOps Yassine Vadim Yvan

TaskBoard est une petite application de gestion de tâches (créer, lister,
terminer, supprimer) écrite en Node.js (Express) avec une base PostgreSQL. Elle
est conteneurisée avec Docker et déployée sur Kubernetes : l'application web
tourne dans un Deployment à 2 réplicas, la base dans un StatefulSet avec un
volume persistant, et la configuration est séparée entre une ConfigMap et un
Secret.

![Architecture](docs/architecture.png)

## Arborescence

```text
taskboard/
|-- app/                     # application Node.js, Dockerfile et tests
|-- db/init.sql              # schéma et tâches d'exemple
|-- compose.yaml             # lancement local avec Docker Compose
|-- k8s/                     # manifestes Kubernetes (appliqués par kubectl apply -f k8s/)
|   `-- examples/            # modèle de Secret, jamais appliqué
|-- docs/                    # schéma d'architecture et rapport
`-- README.md
```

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
connexions.

## Déploiement sur Kubernetes (minikube)

### Prérequis et versions testées

| Outil | Version testée |
| --- | --- |
| minikube (pilote Docker) | v1.39.0 |
| Kubernetes | v1.37.0 |
| kubectl | v1.37.2 |
| Docker | 29.0.1 (Docker Desktop) |
| Image de base de l'application | `node:22-alpine` |
| Base de données | `postgres:16-alpine` |

Vérifiez vos versions avec `minikube version`, `kubectl version` et
`docker version`. kubectl doit avoir au plus une version mineure d'écart avec
le cluster.

> Sous Windows, Docker Desktop installe sa propre version de kubectl, souvent
> trop ancienne. Si `kubectl version` signale un écart de version, placez le
> kubectl installé avec winget en tête du PATH pour la session :
> `$env:Path = "$env:LOCALAPPDATA\Microsoft\WinGet\Links;" + $env:Path`

### Étapes

Toutes les commandes se lancent depuis la racine du dépôt.

1. Démarrer le cluster :

   ```bash
   minikube start --driver=docker --cpus=2 --memory=4096
   ```

2. Construire l'image de l'application et la charger dans minikube :

   ```bash
   docker build -t taskboard-web:1.0.0 ./app
   minikube image load taskboard-web:1.0.0
   ```

   Sans cette étape, les Pods web restent en `ErrImagePull`, car l'image n'est
   publiée sur aucun registre.

3. Créer le namespace, puis le Secret contenant le mot de passe de la base :

   ```bash
   kubectl apply -f k8s/00-namespace.yaml
   kubectl create secret generic db-credentials -n taskboard --from-literal=DB_PASSWORD='<votre-mot-de-passe>'
   ```

   Le vrai mot de passe n'est écrit dans aucun fichier du dépôt. Le fichier
   `k8s/examples/secret.example.yaml` montre seulement le format attendu : il
   se trouve dans un sous-dossier pour ne pas être appliqué par
   `kubectl apply -f k8s/`.

4. Déployer tous les manifestes :

   ```bash
   kubectl apply -f k8s/
   kubectl get pods -n taskboard -w
   ```

   Attendez que `db-0` et les deux Pods `web-…` soient `Running` et `1/1`
   (environ 30 secondes), puis quittez avec `Ctrl + C`. Les Pods web restent
   quelques secondes en `0/1` : leur sonde `/readyz` attend que la base soit
   prête.

5. Ouvrir l'application :

   ```bash
   minikube service web -n taskboard
   ```

   La commande ouvre l'application dans le navigateur. Avec le pilote Docker
   sous Windows ou macOS, elle crée un tunnel : gardez ce terminal ouvert et
   lancez les commandes suivantes dans un autre terminal. Sous Linux,
   l'application est aussi accessible sur `http://$(minikube ip):30080`.

> Le mot de passe n'est lu par PostgreSQL qu'à la première initialisation du
> volume. Pour changer de mot de passe ensuite, supprimez le namespace (voir
> « Nettoyage ») et recommencez à l'étape 3.

### Contenu des manifestes

| Fichier | Rôle |
| --- | --- |
| `00-namespace.yaml` | namespace `taskboard` |
| `10-configmap.yaml` | ConfigMap `web-config` : `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `APP_PORT` |
| `12-db-init-configmap.yaml` | ConfigMap `db-init-script` : script SQL monté dans `/docker-entrypoint-initdb.d` |
| `20-db-statefulset.yaml` | StatefulSet PostgreSQL à 1 réplica, volume de 1 Gi, sonde `pg_isready`, ressources |
| `21-db-service.yaml` | Service `db` de type ClusterIP (port 5432), joignable uniquement dans le cluster |
| `30-web-deployment.yaml` | Deployment `web` à 2 réplicas, sondes `/healthz` et `/readyz`, ressources, `securityContext` non-root |
| `31-web-service.yaml` | Service `web` de type NodePort (port 30080) |
| `examples/secret.example.yaml` | modèle du Secret `db-credentials`, jamais appliqué |

Tous les objets portent les labels `app: taskboard` et `tier: web` ou
`tier: db`.

## Scénarios de validation (T1 à T9)

| Test | Commande | Résultat attendu |
| --- | --- | --- |
| T1 Déploiement complet | `kubectl apply -f k8s/` puis `kubectl get all -n taskboard` | tous les Pods `Running` et `1/1` en moins de 2 minutes |
| T2 Accès externe | `minikube service web -n taskboard` | l'application s'ouvre et affiche la liste des tâches |
| T3 Écriture et lecture | créer 3 tâches dans l'interface, puis rafraîchir | les 3 tâches sont toujours affichées |
| T4 Persistance | `kubectl delete pod db-0 -n taskboard` | `db-0` est recréé, les tâches sont toujours là |
| T5 Auto-réparation | `kubectl delete pod <nom-d-un-pod-web> -n taskboard` | un nouveau Pod remplace l'ancien, l'autre réplica continue de répondre |
| T6 Readiness | `kubectl scale statefulset db --replicas=0 -n taskboard` | les Pods web passent en `0/1` sans redémarrer, puis redeviennent `1/1` après `--replicas=1` |
| T7 Isolation de la base | `kubectl get svc -n taskboard` | le Service `db` est de type ClusterIP, sans NodePort |
| T8 Secrets | voir ci-dessous | aucun mot de passe en clair dans le dépôt ni dans l'image |
| T9 Mise à jour | voir ci-dessous | mise à jour progressive sans coupure, puis retour arrière |

Pour suivre l'état des Pods pendant les tests T4, T5 et T6 :

```bash
kubectl get pods -n taskboard -w
```

La page affiche « Servi par : » suivi du nom du Pod qui a répondu, ce qui
permet de voir la répartition de charge entre les deux réplicas.

### T5 : trouver le nom d'un Pod web

```bash
kubectl get pods -n taskboard -l tier=web
kubectl delete pod <nom-d-un-pod-web> -n taskboard
```

### T6 : couper puis relancer la base

```bash
kubectl scale statefulset db --replicas=0 -n taskboard
kubectl get pods -n taskboard -w
kubectl scale statefulset db --replicas=1 -n taskboard
kubectl get pods -n taskboard -w
```

La colonne `RESTARTS` des Pods web doit rester à 0 : `/healthz` ne dépend pas
de la base, seule `/readyz` échoue.

### T8 : vérifier l'absence de secrets

```bash
git grep -n "<votre-mot-de-passe>"
docker history --no-trunc taskboard-web:1.0.0 | grep -i password
kubectl get secret db-credentials -n taskboard -o yaml
```

Les deux premières commandes ne doivent rien trouver. La troisième montre que
le Secret est seulement encodé en base64, pas chiffré : c'est pourquoi le vrai
Secret n'est jamais versionné. Sous PowerShell, remplacez `grep -i password`
par `Select-String "PASSWORD"`.

### T9 : mise à jour progressive et retour arrière

```bash
docker build -t taskboard-web:1.1.0 ./app
minikube image load taskboard-web:1.1.0
kubectl set image deployment/web web=taskboard-web:1.1.0 -n taskboard
kubectl rollout status deployment/web -n taskboard
kubectl rollout undo deployment/web -n taskboard
kubectl rollout status deployment/web -n taskboard
kubectl get deployment web -n taskboard -o wide
```

Les Pods sont remplacés un par un, et l'application reste accessible pendant
toute la mise à jour. Après `rollout undo`, l'image affichée redevient
`taskboard-web:1.0.0`.

## Nettoyage

```bash
kubectl delete namespace taskboard
```

Cette commande supprime tous les objets du projet, y compris le Secret et le
volume de la base (toutes les tâches sont perdues). Pour arrêter le cluster en
conservant son état, utilisez `minikube stop`. Pour supprimer complètement le
cluster, utilisez `minikube delete`.

## Tests automatisés de l'application

```bash
cd app
npm ci
npm test
```

Les tests utilisent le testeur intégré de Node.js et une fausse base de
données : ils ne nécessitent ni PostgreSQL ni Docker. Ils couvrent `/healthz`,
`/readyz`, `/api/info` et toutes les routes `/api/tasks`, y compris les cas
d'erreur (identifiant invalide, tâche introuvable, titre vide ou trop long,
JSON invalide, erreur de la base).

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
