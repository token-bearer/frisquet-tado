// Valeurs par défaut locales d'OpenFrisquetVisio (copier en ofv/secrets.h, non versionné).
// maj_ofv.sh le recopie dans OpenFrisquetVisio/include/secrets.h.
// Lues uniquement si la clé est absente de la NVS : après une modification, effacer la NVS
// (pio run -e heltec_v3_usb -t erase, puis reflasher) ou modifier la valeur dans le portail.
#pragma once

#define OFV_WIFI_SSID     "MonSSID"
#define OFV_WIFI_PASS     "MonMotDePasse"
#define OFV_HOSTNAME      "frisquet-ofv"          // mDNS : frisquet-ofv.local
#define OFV_PORTAL_PASS   "changer-moi"           // portail web + OTA (défaut amont : admin)
#define OFV_MQTT_HOST     ""                      // vide = MQTT désactivé (écoute seule)

// Installation : NetworkID = mot de synchro réel (YY YY YY YY décalé d'un bit), pas d'association.
#define OFV_NETWORK_ID    {0x00, 0x00, 0x00, 0x00}

// Modules : satellite Z1 physique (écoute seule). Ne PAS activer Connect, sonde ni satellite virtuel
// sans décision explicite (ces modes émettent sur 868 MHz).
#define OFV_USE_SATELLITE_Z1 true
