#!/bin/sh
# Récupère / met à jour OpenFrisquetVisio et réapplique le correctif local (défauts depuis secrets.h + env USB).
# Usage : ofv/maj_ofv.sh            puis : cd ofv/OpenFrisquetVisio && pio run -e heltec_v3_usb -t upload
# Si le correctif ne s'applique plus (amont modifié) : corriger à la main dans OpenFrisquetVisio puis
#   git -C ofv/OpenFrisquetVisio add -N src/EcranLocal.h src/EcranLocal.cpp
#   git -C ofv/OpenFrisquetVisio diff -- src/Config.cpp platformio.ini src/App.h src/App.cpp src/FrisquetManager.h \
#       src/EcranLocal.h src/EcranLocal.cpp > ofv/ofv-local.patch
set -e
ICI=$(cd "$(dirname "$0")" && pwd)
OFV="$ICI/OpenFrisquetVisio"

[ -f "$ICI/secrets.h" ] || { echo "ofv/secrets.h manquant (modèle : ofv/secrets.example.h)"; exit 1; }
[ -d "$OFV/.git" ] || git clone https://github.com/FreedomNX/OpenFrisquetVisio "$OFV"

# Retire le correctif (y compris src/EcranLocal.*), les fichiers régénérés par la compilation (README.md, src/Version.h)
# et include/secrets.h (recopié plus bas). Les fichiers ignorés par l'amont (.pio = cache de compilation) sont conservés.
git -C "$OFV" reset -q --hard
git -C "$OFV" clean -fdq
git -C "$OFV" pull --ff-only
git -C "$OFV" apply "$ICI/ofv-local.patch"
cp "$ICI/secrets.h" "$OFV/include/secrets.h"
git -C "$OFV" log -1 --format='OpenFrisquetVisio %h (%ci) %s'
