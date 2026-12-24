# Wayo Phone Farm pour Mac mini

Console USB locale, mosaïque vidéo et agent Mac configurable v2.14. L’agent et la console sont indépendants. La console seule suffit pour voir et contrôler les écrans. Aucun serveur Wayo Ads, Next.js ou SQLite à installer sur ce Mac.

## 1. Préparer le deuxième Mac

Installer les outils de ligne de commande Apple si nécessaire avec `xcode-select --install`. Installer [Homebrew](https://brew.sh/fr/) et ouvrir un nouveau Terminal. Utiliser un compte macOS standard avec accès à Homebrew. Installer Chrome pour la vidéo WebCodecs.

Depuis un dépôt privé, donner au compte GitHub du deuxième Mac l’accès en lecture et authentifier Git. Remplacer l’URL par celle du dépôt publié si elle diffère.

```bash
mkdir -p ~/Wayo
cd ~/Wayo
git clone https://github.com/Decloedt-Cloud/wayo-phone-farm.git
cd wayo-phone-farm
```

Sans GitHub, transférer l’archive par AirDrop, la décompresser et placer le dossier wayo-phone-farm dans ~/Wayo. Éviter d’écraser un dossier existant.

## 2. Installer et lancer la console

```bash
cd ~/Wayo/wayo-phone-farm
./scripts/install.sh
./scripts/farm.sh usb
./Ouvrir\ Phone\ Farm.command
```

L’installation utilise Node 24, ADB et scrcpy via Homebrew et les dépendances npm verrouillées. Les tests ne déclenchent aucun envoi. Pour la vidéo, la version de scrcpy testée est 5.1. En cas d’incompatibilité, l’affichage peut revenir aux captures.

Sur Android, activer le débogage USB, déverrouiller l’appareil et autoriser uniquement le Mac prévu. Une ligne device avec un chemin USB indique un appareil autorisé. Brancher chaque appareil sur un seul Mac.

Ouvrir [Tous les écrans](http://127.0.0.1:47870/#tous) dans Chrome. Laisser la fenêtre Terminal de la console ouverte. Activer Contrôler uniquement pour le téléphone choisi. Utiliser Modifier pour le nom et l’emplacement local. Les affectations de la console et celles de l’agent sont distinctes. Ne pas exposer les ports ADB ou la console sur Internet.

## 3. Raccorder Wayo Ads, facultatif

Créer un agent distinct dans Super Admin → Phone Farm → Agents. Faire établir par l’autorité approuvée de la gateway un certificat client propre à ce nouveau Mac. Ne jamais recopier la clé du premier Mac. Le nom suggéré est Mac-mini-02. Si la création demande une empreinte, récupérer celle du nouveau certificat avec la commande fingerprint avant de terminer l’enregistrement.

Sur le deuxième Mac, déposer par un canal sécurisé agent.crt, agent.key et ca.pem dans le dossier certs créé par l’installation. Ne pas les mettre dans le dépôt.

```bash
cd ~/Wayo/wayo-phone-farm
chmod 600 "$HOME/Library/Application Support/WayoPhoneFarm/certs/agent.key"
./scripts/farm.sh fingerprint
./scripts/farm.sh setup
./scripts/farm.sh check
./scripts/farm.sh start
```

Entrer l’identifiant réel attribué dans Wayo Ads puis le nom et chaque paire hub/port, par exemple `1 1`. Le premier lancement est en mode inventory uniquement. Vérifier l’accès sortant à wayomatching.wayo.agency sur 8443 et l’autorisation de la nouvelle IP sur le VPS si nécessaire. Le port 443 nécessite une passerelle compatible mTLS.

Vérifier la présence des appareils dans Super Admin et lancer `./scripts/farm.sh status` dans un autre Terminal depuis le même dossier. Contrôler lastAck. Arrêter le lancement manuel avec Ctrl+C avant d’activer le service.

## 4. Démarrage et mises à jour

```bash
./scripts/farm.sh enable
./scripts/farm.sh status
```

L’agent démarre à l’ouverture de session. La console se lance séparément par double-clic sur Ouvrir Phone Farm.command. Pour désactiver le service, utiliser `./scripts/farm.sh disable`. Ne pas activer deux agents sur le même appareil.

Pour une installation Git, arrêter la console et l’agent, puis utiliser `git pull --ff-only` et relancer `./scripts/install.sh`. Réactiver les services voulus après vérification.

Les fichiers personnels restent dans `~/Library/Application Support/WayoPhoneFarm/`. Les modes et limites sont détaillés dans [le guide de l’agent](mac-agent/README.md). Le mode draft peut déclencher des envois réels. La version expérimentale de confirmation Instagram n’est pas incluse. La capacité de 30 téléphones physiques reste à valider.
