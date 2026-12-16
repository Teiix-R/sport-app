# Appli sport — version 1

Appli web installable sur téléphone (iPhone et Android), avec un compte par personne.
Chacun ne voit que ses propres données. Fonctionne sans réseau pendant la séance : tout part au serveur dès que le réseau revient.

## Ce que fait la version 1

- **Aujourd’hui** : séance A, B ou C du jour, versions Top / Calme / Flemme, flamme de la semaine, bilan du dimanche, mode reprise après une pause.
- **Séance** : échauffement, images et consignes, charges proposées d’après la dernière fois, séries préremplies, bouton « Tout fait comme prévu », chrono de repos, répétitions en réserve, remplacer un exercice, bouton « J’ai mal » (la poitrine arrête la séance).
- **Fin de séance** : fatigue, douleur et où, sommeil, moral, note. Durée, volume et records sont calculés seuls.
- **Cycles** : macrocycle de 24 semaines en 3 blocs de 8, phases de 3 + 3 + 1 + 1 semaines. Reculer ou avancer d’une semaine, préparer le cycle suivant, modifier ses séances.
- **Suivi** : flamme (avec 1 joker par mois), statistiques, repères de l’OMS, records, 31 badges, historique, mensurations et photos privées.
- **Bibliothèque** : 887 exercices (free-exercise-db, domaine public, noms en anglais), ou créer le sien.
- **Profil** : rappels pour l’agenda (.ics), export JSON et CSV, mot de passe, suppression du compte.

## En ligne aujourd’hui

Adresse : https://sport.heybruno.fr — projet `sport-app` du Docker Manager Hostinger, défini dans `deploy/hostinger-docker-manager.yml`. Données dans `/opt/sport-app/data` sur le VPS.

**Mettre à jour :** pousser sur `main`, puis redémarrer le projet `sport-app` (hPanel › VPS › Docker Manager, ou demander à Claude). Le conteneur récupère la dernière version à chaque démarrage.

## Hors connexion

L’appli garde sur le téléphone le code, la liste des 887 exercices et les images des exercices utilisés dans les séances (téléchargés en arrière-plan). Profil › Hors connexion permet de garder aussi toutes les images de la bibliothèque (environ 50 Mo). Les images de la bibliothèque sont copiées sur le serveur, dans `/opt/sport-app/data/img`, à la première demande. Sans réseau, les séances s’enregistrent sur le téléphone et partent au serveur au retour du réseau ; le coach et les photos demandent du réseau.

## Activer le coach

Le coach utilise Claude via l’API Anthropic, payée à l’usage.

1. Crée une clé sur https://console.anthropic.com (Settings › API Keys) et fixe une limite de dépense mensuelle.
2. Ajoute-la au projet `sport-app` du Docker Manager, dans ses variables d’environnement, en gardant la ligne existante :
   ```
   INVITE_CODE=…
   ANTHROPIC_API_KEY=sk-ant-…
   ```
3. Redéploie le projet. Ne mets jamais la clé dans le code ni sur GitHub.

Ce que le coach peut proposer (toujours validé par un bouton) : réécrire ou retoucher une séance, créer un exercice, changer le rythme, avancer ou reculer dans le cycle, changer un bloc à venir, lancer un nouveau cycle. Plusieurs changements forment un seul plan.

Réglages facultatifs : `COACH_MODEL` (modèle, par défaut `claude-haiku-5-5`, le plus économe), `COACH_DAILY_LIMIT` (messages par personne et par jour, 20 par défaut), `COACH_MONTHLY_TOKENS` (plafond mensuel pour tout le serveur, 3 millions de jetons par défaut).

## Mettre en ligne sur un autre serveur (Docker)

Il te faut : un VPS avec Docker, et un nom de domaine (ou sous-domaine) qui pointe vers l’IP du VPS (enregistrement DNS de type A).

1. Copie ce dossier sur le VPS, par exemple dans `/opt/appli-sport`.
2. Crée le fichier de configuration :
   ```sh
   cd /opt/appli-sport
   cp .env.example .env
   nano .env   # mets ton code d’invitation et ton domaine
   ```
3. Lance :
   ```sh
   docker compose up -d --build
   ```
   Caddy obtient le certificat HTTPS tout seul. Les ports 80 et 443 doivent être ouverts.
4. Ouvre `https://ton-domaine` sur ton téléphone, crée ton compte avec le code d’invitation.
5. Installe-la sur l’écran d’accueil :
   - iPhone : Safari › bouton Partager › « Sur l’écran d’accueil ».
   - Android : Chrome › menu ⋮ › « Installer l’application ».

**Si un autre site tourne déjà sur le VPS** (ports 80/443 pris) : supprime le service `caddy` de `docker-compose.yml`, ajoute `ports: ["127.0.0.1:3000:3000"]` au service `app`, et fais pointer ton serveur web existant vers `http://127.0.0.1:3000`.

**Sans Docker** : Node 22.13 ou plus récent, puis `INVITE_CODE=... node server.js` derrière un serveur HTTPS (nginx, Caddy…). L’appli doit être servie en HTTPS (sinon mets `SECURE_COOKIE=false`, uniquement pour un test local).

## Inviter des potes

Donne-leur l’adresse et le code d’invitation. Pour changer le code : modifie `.env` puis `docker compose up -d`.

## Sauvegardes

Tout est dans le dossier `data/` (base `appli.db` et photos). Sauvegarde automatique chaque nuit :

```sh
crontab -e
# ajoute la ligne :
15 3 * * * cd /opt/appli-sport && ./scripts/sauvegarde.sh
```

Les 30 dernières sauvegardes sont gardées dans `backups/`. Copie-les ailleurs de temps en temps.

## Mettre à jour

Remplace les fichiers (sauf `data/` et `.env`), puis `docker compose up -d --build`. Les données restent.

## Modifier le contenu

- Exercices, séances A/B/C, échauffements, phases et cycles : `public/program.js`, en données uniquement.
- Chacun peut aussi modifier ses séances depuis l’appli (Cycles › Modifier mes séances).

## Développement local

```sh
npm run dev   # http://localhost:3000, code d’invitation : test-local
```

Aucune dépendance à installer : Node seul suffit.

## Pour plus tard (version 2)

- Coach dans l’appli (Claude via l’API Anthropic, clé côté serveur, limite par personne).
- Plus de repères mondiaux (force par poids de corps, souplesse, endurance).
- Test « soldat » toutes les 8 semaines, défis mensuels, message à soi-même, partenaire témoin, chrono par rounds.
- Traduction des consignes de la bibliothèque.

## Données et sécurité

- Mots de passe hachés (scrypt), sessions par cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
- Chaque requête vérifie le compte : un utilisateur ne peut ni lire ni modifier les données d’un autre (photos comprises).
- Limite d’essais de connexion, code d’invitation obligatoire pour créer un compte.
- Chacun peut tout exporter ou supprimer son compte depuis Profil.
