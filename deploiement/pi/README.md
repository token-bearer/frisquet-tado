# Déploiement sur le Raspberry Pi 5

Procédure validée le 2026-12-03 : Pi 5 2 Go, Raspberry Pi OS Trixie 64 bits (bureau labwc), système sur SSD NVMe
(HAT Waveshare PoE M.2 (C)), Touch Display 2 5", sans clavier.

| Fichier | Rôle |
|---|---|
| `installer.sh` | sur le Pi, en `sudo` : Node 24, mosquitto, chromium, broker, `.env`, dépendances, service, kiosk, tactile |
| `deployer.sh` | depuis le Mac : copie le code du dépôt (hors fichiers ignorés), `npm ci`, compilation, relance du service (sans `sudo`) |
| `frisquet.service` | service systemd (utilisateur `pi`, relance automatique) |
| `mosquitto.conf`, `mosquitto.acl` | broker local, ouvert au réseau avec mot de passe ; droits par compte (app en lecture seule) |
| `kiosk.sh` | lancé par l'autostart labwc depuis le dépôt : attend le serveur, ouvre Chromium (Wayland) en plein écran sur `http://localhost:8080/?coffret` et le relance s'il se ferme |

## 1. Écrire le système (depuis le Mac, par le câble USB-C du Pi)

Pas besoin de lecteur de carte : en mode **RPIBOOT**, le Pi expose au Mac sa microSD et son NVMe comme disques USB.

```bash
brew install libusb pkgconf
cd outils && git clone --depth=1 https://github.com/raspberrypi/usbboot && cd usbboot && make   # outils/usbboot/ est ignoré par git
./rpiboot -d mass-storage-gadget64
```

Pi **sans aucune alimentation** (PoE débranché), **bouton d'alimentation enfoncé** en branchant l'USB-C **directement sur
le Mac** (pas de dock : le Pi disparaît entre deux étages de démarrage). Dans Raspberry Pi Imager, cible = le NVMe
(ou la microSD), puis Modifier réglages :

- **Général** : nom d'hôte `frisquet`, **utilisateur `pi` + mot de passe** (sans utilisateur, la clé SSH n'est rattachée
  à aucun compte et la connexion est refusée), fuseau Europe/Paris, clavier fr, pas de Wi-Fi ;
- **Services** : SSH par **clé publique uniquement**, coller `~/.ssh/id_ed25519_frisquet.pub` (commentaire
  `passerelle-frisquet`) ; Imager préremplit sinon avec une autre clé.

Écriture limitée à ~40 Mo/s (USB 2 en mode RPIBOOT). Le Pi démarre ensuite sur la microSD si elle est démarrable, sinon
sur le NVMe : une microSD vide peut rester en place comme secours. Premier démarrage : 1 à 2 min (agrandissement, redémarrage).
Au bureau sans PoE : chargeur USB-C + RJ45 (un chargeur 5 V 3 A suffit, avertissement de sous-tension sans gravité).

## 2. Installer

```bash
ssh -i ~/.ssh/id_ed25519_frisquet -o IdentitiesOnly=yes pi@frisquet.local    # ajouter -6 si l'IPv4 ne passe pas
```

Depuis le Mac, copier le code et le fabric Matter (**arrêter avant tout contrôleur Matter sur le Mac** : un seul actif) ;
le premier `deployer.sh` échoue au `npm ci` tant que Node n'est pas installé, c'est attendu :

```bash
deploiement/pi/deployer.sh --matter
```

Réglages et code d'accès éventuels : copier `app/donnees/reglages.json` et `acces.json` dans `~/frisquet/app/donnees/`
(ou passer par Réglages → Sauvegarde). Puis sur le Pi, mot de passe de `pi` demandé :

```bash
sudo bash ~/frisquet/deploiement/pi/installer.sh
sudo reboot
```

L'installeur crée `app/.env` (`SOURCE_PIECES=matter`, `OFV_ECRITURE=0`, compte MQTT `frisquet` de l'app, en lecture seule),
le compte MQTT `ofv` du Heltec (identifiants dans `~/frisquet/ofv-mqtt.txt`, à saisir dans le portail OFV avec l'hôte
`frisquet.local`, résolu par mDNS), l'ACL du broker (`mosquitto.acl` : seul `ofv` écrit sous
`frisquet/`, car `z1/ecrasementConsigne/set` déclenche l'émission), et remplace l'autostart du bureau par le kiosk.

Gaz mois par mois (Connect) : ajouter à la main dans `~/frisquet/app/.env` l'adresse et le mot de passe du portail OFV
(`OFV_PORTAIL_URL=http://frisquet-ofv.local`, `OFV_PORTAIL_MDP='…'`, celui de `OFV_PORTAL_PASS`), puis relancer l'app.
Sans eux, seuls les jours (veille publiée en MQTT) sont gardés.

## 3. Mettre à jour

```bash
deploiement/pi/deployer.sh            # SSH_OPTS=-6 pour forcer l'IPv6 ; PI=pi@<adresse> pour un autre hôte
```

## Points notés à l'installation

- **Écran** : Touch Display 2 détecté sans `dtoverlay` (DSI-2), en portrait natif ; retourné à 180° dans le boîtier par
  `kiosk.sh` (`wlr-randr`, variable `ROTATION`), le tactile suit grâce à `mapToOutput="DSI-2"` dans `rc.xml`.
- **Tactile** : Raspberry Pi OS émule une souris (`mouseEmulation="yes"` dans `~/.config/labwc/rc.xml`), ce qui bloque
  le défilement au doigt dans Chromium ; l'installeur le passe à `no`. L'outil « Écran » du bureau peut le réécrire.
- **Mise à jour de l'interface** : après un déploiement, la page se recharge d'elle-même à la reconnexion si le script
  compilé a changé (sinon le kiosk garde l'ancienne version indéfiniment).
- **sudo** demande le mot de passe : `deployer.sh` relance donc le service par `SIGTERM` (arrêt propre, systemd relance).
- **Journal** : l'URL MQTT est affichée sans son mot de passe.
- **SSH depuis le Terminal du Mac** : l'IPv4 a parfois expiré alors que le ping passait (filtre réseau côté Mac
  soupçonné) ; `-6` contourne.
- **Rétroéclairage** : coupé en veille par l'application (`bl_power` de `/sys/class/backlight/*`, route `/api/ecran` réservée à localhost) ; écriture permise au groupe `video` par la règle udev de l'installeur.
