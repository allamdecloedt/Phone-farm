# Wayo Phone Farm sur macOS

Chaque Mac ouvre une session WSS pour ses propres téléphones. Wayo Ads reste la source des invitations. Conservez le dépôt entier et ses scripts. Ne démarrez ni Next.js, ni le serveur bridge local, ni un worker SQLite sur le nouveau Mac.

## Nouveau Mac

Prérequis : Homebrew et un compte macOS standard avec les autorisations d’installation nécessaires. Conservez cette arborescence dans un dossier stable sous votre dossier personnel. Évitez les dossiers synchronisés et les téléchargements temporaires.

Depuis la racine du dépôt ou du ZIP extrait :

1. Lancez `./scripts/install.sh`. Ce script installe les outils manquants avec Homebrew et les dépendances locales verrouillées avec npm. Les dépendances partagées de Homebrew peuvent évoluer. Utilisez `./scripts/install.sh --check-only` pour éviter les installations Homebrew, npm ci reste exécuté.
2. Branchez et autorisez les appareils. `./scripts/farm.sh usb` liste les appareils. Lancez `./scripts/farm.sh setup` et saisissez l’identifiant enregistré dans Wayo Ads, le nom, puis le hub et le port des seuls appareils autorisés. Les nouveaux appareils démarrent en inventaire simple.
3. Faites provisionner une paire clé privée/certificat client **distincte pour chaque Mac** par l’autorité approuvée du gateway. Placez agent.crt, agent.key et ca.pem dans `~/Library/Application Support/WayoPhoneFarm/certs/`. Protégez la clé avec `chmod 600 "$HOME/Library/Application Support/WayoPhoneFarm/certs/agent.key"`. Ne recopiez pas les secrets d’un autre Mac.
4. Vérifiez `./scripts/farm.sh fingerprint` et associez cette empreinte dans Super Admin → Phone Farm → Agents. Le certificat identifie la session sur le serveur. Le nom et l’identifiant de configuration ne remplacent pas cet enregistrement.
5. Lancez `./scripts/farm.sh check` pour vérifier les fichiers et l’inventaire local. Puis `./scripts/farm.sh start` pour un essai au premier plan. Vérifiez l’apparition des appareils dans Super Admin et le dernier ACK via `./scripts/farm.sh status`. Arrêtez le test avec Ctrl+C.
6. `./scripts/farm.sh enable` installe le LaunchAgent et le lance dans la session courante. Le démarrage a lieu à l’ouverture de session. Gardez la session ouverte et le Mac alimenté. `stop` arrête le service courant, `disable` désactive aussi le prochain démarrage en conservant le fichier. Après un changement de dossier, désactivez puis réactivez le service.

## Configuration

Le dossier local `~/Library/Application Support/WayoPhoneFarm` contient config.json, certs, status.json et les réservations anti-doublons. Pour des tests isolés, WAYO_HOME accepte un autre chemin absolu. Les emplacements couvrent trois hubs, chacun numéroté de 1 à 10. Exemple de ligne dans devices :

```json
{"serial":"SERIE_USB","hub":1,"slot":1,"mode":"inventory"}
```

- inventory transmet uniquement l’état des appareils USB autorisés avec leur identifiant ADB.
- inbox ouvre une page privée sur l’appareil ciblé à réception d’une invitation. Les ports locaux 47831 à 47860 sont réservés aux tunnels USB. Cette page est en lecture seule. Elle ne lance aucune tentative.
- draft ajoute la préparation de brouillons via scrcpy sur OPPO compatible, selon l’écran actif. Le presse-papiers Android est remplacé. Un ordre autorisé peut entraîner une tentative automatique. Ce mode dépend des versions d’Instagram et de scrcpy.

Modifiez config.json hors exécution. Les appareils non inscrits sont ignorés. Ne réutilisez jamais une série sur deux agents. Le protocole utilise le port 8443 testé sur le premier Mac. Passez à 443 uniquement quand le proxy mTLS est validé. La passerelle doit accepter l’IP du nouveau Mac.

## Mise à jour et retour arrière

Conservez l’ancienne version du code. Désactivez le service, extrayez la nouvelle version dans un autre dossier, relancez install.sh puis check et enable. Pour revenir en arrière, désactivez la nouvelle version et réactivez l’ancienne. La configuration et les réservations restent séparées du code. Pour le premier Mac uniquement, avant remplacement, arrêtez son agent historique et conservez ses propres dossiers private/opened et private/attempts dans le nouveau dossier local. Ne lancez jamais les deux versions en parallèle.

Le ZIP se construit depuis le dépôt avec `git archive --format=zip --prefix=wayo-phone-farm/ -o ../wayo-phone-farm.zip HEAD`. Il ne contient ni clé, ni certificat, ni liste de téléphones.

## Ordre d’envoi depuis Wayo Ads

En mode draft sur OPPO compatible, pour une **nouvelle** invitation uniquement, le gateway peut inclure dans le payload INVITATION_DISPATCH les deux champs suivants après une décision explicite d’envoi dans Wayo Ads.

- `send` vaut le booléen `true`.
- `sendAuthorizedAt` contient la date UTC ISO 8601 émise par Wayo Ads au dispatch. Un renouvellement explicite est possible.

Le délai de validité est de 60 secondes au moment du clic. Le serveur doit vérifier les droits, l’affectation à l’appareil et les exclusions. L’import de file reste en send:false. L’agent exige un nouveau brouillon vérifié, le destinataire, le texte exact et un bouton actif. Il conserve une réservation avant la tentative. Un résultat unconfirmed nécessite une vérification dans Instagram. Aucun statut SENT ne doit être déduit de la réception WSS ou d’un clic.

## Rapports WSS de la version 2.14

Le module invitation-report.mjs transmet INVITATION_REPORT dans une enveloppe version 1. Le payload contient invitationId, phase et éventuellement reasonCode. La compatibilité du schéma reste à valider sur la passerelle après migration Prisma.

Pour send=false, une ouverture vérifiée produit OPENED et la page USB refuse les requêtes POST. Le Mac signale RECEIVED à l’acceptation puis PROCESSING au démarrage de l’ouverture. Un appui sans preuve de livraison produit ATTEMPTED puis UNCONFIRMED. Ces deux phases maintiennent le téléphone BUSY selon le contrat serveur. Prévoir une résolution côté Wayo Ads. Le Mac ne déclare jamais SENT. SKIPPED indique un cas ignoré avant tentative et FAILED une erreur technique. Une autorisation périmée en attente ne clôt pas l’invitation, car le serveur peut la renouveler.

La file de transmission en mémoire conserve jusqu’à 1 000 rapports non transmis pendant une déconnexion. Aucune garantie de livraison après écriture sur le socket ou redémarrage. Les ACK ne sont pas rapprochés individuellement des rapports. Les historiques locaux de tentative restent séparés des rapports.

Les motifs suivent la liste fermée de agent-reasons.ts. Un texte identique déjà présent dans le champ produit SKIPPED avec duplicate_skipped. Un autre brouillon dans la conversation vérifiée produit SKIPPED avec dm_thread_already_open. Ces deux cas ne prouvent aucune livraison. La retransmission d’un ordre déjà traité ne remplace pas son résultat. Un motif non reconnu devient unknown. Les phases sans motif n’en ajoutent pas.
