# Déploiement sur le Raspberry Pi 5

Non testé (Pi pas encore reçu) : procédure de départ, à valider et corriger à la première installation.

1. **Raspberry Pi OS (64 bits, avec bureau)** sur microSD ; utilisateur `pi`, SSH activé, nom d'hôte `frisquet`.
2. Écran Touch Display 2 5" : selon la doc Raspberry Pi, ajouter dans `/boot/firmware/config.txt`
   `dtoverlay=vc4-kms-dsi-ili9881-5inch` (à vérifier) ; orientation native portrait = celle de l'interface.
3. **PoE** : port UniFi en PoE+ (802.3at).
4. Logiciels :
   ```bash
   sudo apt update && sudo apt install -y mosquitto git
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs   # Node ≥ 22.18
   ```
5. **Broker** : copier `mosquitto.conf` dans `/etc/mosquitto/conf.d/frisquet.conf`, créer le compte
   (`sudo mosquitto_passwd -c /etc/mosquitto/passwd frisquet`), `sudo systemctl restart mosquitto`.
   Dans le portail OFV : MQTT = IP du Pi, même compte.
6. **Application** :
   ```bash
   git clone <dépôt> ~/frisquet && cd ~/frisquet/app && npm ci && npm run build
   cp .env.example .env    # MQTT_URL=mqtt://frisquet:<mdp>@localhost, SOURCE_PIECES=matter…
   sudo cp ../deploiement/pi/frisquet.service /etc/systemd/system/ && sudo systemctl enable --now frisquet
   ```
   Le fabric Matter (`.matter-data`) se recopie depuis le Mac (`scp -r`), jamais par git.
7. **Kiosk** (bureau Wayland labwc) : `~/.config/labwc/autostart` :
   ```bash
   chromium --kiosk --noerrdialogs --disable-infobars --password-store=basic http://localhost:8080 &
   ```
