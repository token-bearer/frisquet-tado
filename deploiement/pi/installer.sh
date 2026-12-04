#!/usr/bin/env bash
# Installation de la passerelle sur le Raspberry Pi (Raspberry Pi OS Trixie 64 bits, bureau labwc, utilisateur pi).
# Prérequis : le dépôt copié dans /home/pi/frisquet (rsync depuis le Mac, voir README.md).
# Usage : sudo bash /home/pi/frisquet/deploiement/pi/installer.sh   (relançable sans risque)
set -euo pipefail

UTILISATEUR=pi
RACINE=/home/$UTILISATEUR/frisquet
APP=$RACINE/app
ICI=$RACINE/deploiement/pi
NODE_MAJEUR=24

[ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }
[ -f "$APP/package.json" ] || { echo "Dépôt absent de $RACINE : le copier d'abord depuis le Mac." >&2; exit 1; }
en_pi() { sudo -u "$UTILISATEUR" -H "$@"; }

echo "== Node $NODE_MAJEUR (dépôt NodeSource), mosquitto, chromium"
install -d -m 0755 /etc/apt/keyrings
if [ ! -f /etc/apt/keyrings/nodesource.gpg ]; then
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
fi
echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_$NODE_MAJEUR.x nodistro main" \
  > /etc/apt/sources.list.d/nodesource.list
apt-get update
apt-get install -y nodejs mosquitto mosquitto-clients chromium
node -v

echo "== Broker MQTT : compte frisquet (app, lecture seule, mot de passe dans app/.env), compte ofv (Heltec)"
install -m 0644 "$ICI/mosquitto.conf" /etc/mosquitto/conf.d/frisquet.conf
install -m 0640 -g mosquitto "$ICI/mosquitto.acl" /etc/mosquitto/acl
if [ ! -f "$APP/.env" ]; then
  MDP=$(openssl rand -hex 12)
  : > /etc/mosquitto/passwd
  mosquitto_passwd -b /etc/mosquitto/passwd frisquet "$MDP"
  sed -e 's/^SOURCE_PIECES=.*/SOURCE_PIECES=matter/' \
      -e "s|^MQTT_URL=.*|MQTT_URL=mqtt://frisquet:$MDP@localhost|" \
      -e 's/^OFV_ECRITURE=.*/OFV_ECRITURE=0/' \
      "$APP/.env.example" > "$APP/.env"
  chown "$UTILISATEUR:$UTILISATEUR" "$APP/.env"
  chmod 600 "$APP/.env"
fi
# Compte du Heltec : mot de passe à saisir dans le portail OFV, lisible par pi seul (cat ~/frisquet/ofv-mqtt.txt)
if ! grep -q '^ofv:' /etc/mosquitto/passwd; then
  MDP_OFV=$(openssl rand -hex 12)
  mosquitto_passwd -b /etc/mosquitto/passwd ofv "$MDP_OFV"
  printf 'MQTT pour le portail OFV : hôte = IP du Pi, port 1883, utilisateur ofv, mot de passe %s, base frisquet\n' "$MDP_OFV" \
    > "$RACINE/ofv-mqtt.txt"
  chown "$UTILISATEUR:$UTILISATEUR" "$RACINE/ofv-mqtt.txt"
  chmod 600 "$RACINE/ofv-mqtt.txt"
fi
chown root:mosquitto /etc/mosquitto/passwd
chmod 640 /etc/mosquitto/passwd
systemctl enable mosquitto
systemctl restart mosquitto

echo "== Application : dépendances et interface compilée"
cd "$APP"
en_pi npm ci --no-audit --no-fund
en_pi npm run build

echo "== Rétroéclairage pilotable par l'application (veille, IHM-06) : groupe video, dont pi fait partie"
cat > /etc/udev/rules.d/90-frisquet-retroeclairage.rules <<'REGLE'
SUBSYSTEM=="backlight", RUN+="/bin/chgrp video /sys%p/bl_power /sys%p/brightness", RUN+="/bin/chmod g+w /sys%p/bl_power /sys%p/brightness"
REGLE
udevadm control --reload
udevadm trigger --subsystem-match=backlight

echo "== Clé USB de sauvegarde (CFG-07) : le service, hors session graphique, monte et démonte les clés par udisks2"
cat > /etc/polkit-1/rules.d/50-frisquet-usb.rules <<REGLE
// Passerelle Frisquet : l'application (utilisateur $UTILISATEUR) monte une clé USB le temps d'un export ou d'un import.
// Disques internes (NVMe) exclus : ils relèvent de filesystem-mount-system, non accordé ici.
polkit.addRule(function (action, subject) {
  if (subject.user == "$UTILISATEUR" && [
      "org.freedesktop.udisks2.filesystem-mount",
      "org.freedesktop.udisks2.filesystem-mount-other-seat",
      "org.freedesktop.udisks2.filesystem-unmount-others"
    ].indexOf(action.id) >= 0) return polkit.Result.YES;
});
REGLE

echo "== Service systemd"
install -m 0644 "$ICI/frisquet.service" /etc/systemd/system/frisquet.service
systemctl daemon-reload
systemctl enable frisquet
systemctl restart frisquet

echo "== Kiosk (écran du coffret)"
chmod 0755 "$ICI/kiosk.sh"
rm -f /usr/local/bin/frisquet-kiosk        # ancienne copie : le kiosk est lancé depuis le dépôt (mis à jour par deployer.sh)
AUTOSTART=/home/$UTILISATEUR/.config/labwc/autostart
en_pi mkdir -p "$(dirname "$AUTOSTART")"
if [ -f "$AUTOSTART" ] && ! grep -q kiosk "$AUTOSTART"; then cp "$AUTOSTART" "$AUTOSTART.avant-frisquet"; fi
# Remplace l'autostart système (panneau, bureau, mise en veille de l'écran) : seule l'interface s'affiche.
echo "$ICI/kiosk.sh &" > "$AUTOSTART"
chown "$UTILISATEUR:$UTILISATEUR" "$AUTOSTART"
# Tactile : Raspberry Pi OS convertit le toucher en souris (mouseEmulation), ce qui empêche le défilement au doigt
# dans Chromium. On le rend natif ; l'outil « Écran » de Raspberry Pi OS peut réécrire ce fichier.
RC=/home/$UTILISATEUR/.config/labwc/rc.xml
[ -f "$RC" ] && sed -i 's/mouseEmulation="yes"/mouseEmulation="no"/' "$RC"
# Clé USB : le panneau de Raspberry Pi OS (lancé sous le kiosk) la monterait dès le branchement et la laisserait montée ;
# l'application la monte elle-même le temps d'un export ou d'un import (CFG-07).
PANNEAU=/home/$UTILISATEUR/.config/wf-panel-pi/wf-panel-pi.ini
en_pi mkdir -p "$(dirname "$PANNEAU")"
en_pi touch "$PANNEAU"
grep -q '^\[panel\]' "$PANNEAU" || echo '[panel]' >> "$PANNEAU"
sed -i -e '/^ejecter_automount=/d' -e '/^\[panel\]/a ejecter_automount=false' "$PANNEAU"

echo
systemctl --no-pager --lines=5 status frisquet || true
echo "Terminé. Kiosk au prochain redémarrage (sudo reboot)."
