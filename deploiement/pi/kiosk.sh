#!/usr/bin/env bash
# Kiosk de l'écran du coffret : attend le serveur local puis ouvre l'interface en plein écran (?coffret = veille et alerte).
URL="http://localhost:8080/?coffret"
for _ in $(seq 1 60); do curl -fs -o /dev/null http://localhost:8080/ && break; sleep 2; done
exec chromium --kiosk --noerrdialogs --disable-infobars --no-first-run --password-store=basic \
  --disable-session-crashed-bubble --overscroll-history-navigation=0 --disable-pinch \
  --disable-features=Translate "$URL"
