#!/usr/bin/env bash
# Kiosk de l'écran du coffret : attend le serveur local puis ouvre l'interface en plein écran (?coffret = veille et alerte).
# Chromium est relancé s'il se ferme ou plante ; pour recharger l'interface à la main : pkill -f chromium.
URL="http://localhost:8080/?coffret"
# Écran retourné dans le boîtier (180°) ; le tactile suit (rc.xml : mapToOutput="DSI-2"). normal pour revenir.
ROTATION=180
wlr-randr --output DSI-2 --transform "$ROTATION" || true
for _ in $(seq 1 60); do curl -fs -o /dev/null http://localhost:8080/ && break; sleep 2; done
while true; do
  chromium --ozone-platform=wayland --kiosk --noerrdialogs --disable-infobars --no-first-run --password-store=basic \
    --disable-session-crashed-bubble --overscroll-history-navigation=0 --disable-pinch \
    --disable-features=Translate "$URL"
  sleep 3
done
