# Matériel

## Cible retenue (2026-11-29)

| Élément | Référence | Rôle |
|---|---|---|
| Raspberry Pi 5 **2 Go** | — | application web, broker MQTT, contrôleur Matter, kiosk |
| Waveshare **PoE M.2 HAT+ (C)** | WV31536 | PoE 802.3af/at → 5 V jusqu'à 4,5 A (25 W), emplacement NVMe M.2 (NVMe seulement), compatible Active Cooler, header 40 broches traversant |
| Raspberry Pi **Touch Display 2** 5" | SC1975 | 720 × 1280 (portrait), DSI, tactile ; interface en Chromium kiosk |
| Active Cooler officiel | SC1148 | refroidissement |
| Stockage | SSD NVMe 2230 Micron 2500 512 Go (système) + microSD 64 Go (secours) | NVMe seulement sur ce HAT (pas de SATA) ; lien PCIe Gen2/3 |
| Heltec WiFi LoRa 32 **V3** | (déjà possédé) | pont radio 868 MHz sous OpenFrisquetVisio ; alimenté par un port USB du Pi, dialogue en Wi-Fi/MQTT |

- Port du switch UniFi à régler en **PoE+ (802.3at)** pour le Pi 5 + écran + Heltec.
- Ancienne carte passerelle maison (ESP32-S3 + SX1262 + RP2350, KiCad v1/v2, variantes modules / Pi Zero) : abandonnée,
  archivée sous le tag git `archive/carte-passerelle`.

## Heltec WiFi LoRa 32 V3

| Élément | Détail |
|---|---|
| Carte | Heltec WiFi LoRa 32 **V3** : ESP32-S3 + SX1262 (863–928 MHz), OLED SSD1306 128×64, USB-série CP2102 |
| SX1262 | NSS 8, SCK 9, MOSI 10, MISO 11, RST 12, BUSY 13, DIO1 14, **TCXO 1,8 V** |
| OLED | SDA 17, SCL 18, RST 21 ; alimentation Vext GPIO 36 = LOW |
| Bouton PRG | GPIO 0, actif bas |
| LED orange clignotante | LED de charge sans batterie : normal |
| Port série (Mac) | `/dev/cu.usbserial-0001`, 115 200 bauds (pas besoin de « USB CDC On Boot ») |

## Alimentation et emplacement

- **Alimentation** : switch **UniFi USW-Flex-2.5G-8-PoE** (8 ports PoE++ 802.3bt, rétrocompatibles af/at = PoE standard, pas passif) ;
  budget selon son alimentation : 196 W (adaptateur 210 W), 76 W (entrée PoE+++), 46 W (PoE++), 16 W (PoE+). Pi 5 + écran
  + Heltec ≈ 8–12 W en usage (pointes plus hautes au démarrage) → PoE+ par le HAT. Banc actuel (Heltec V3 seul) < 1 W via
  **séparateur PoE 802.3af/at → USB-C 5 V** (attention au courant minimal ~100 mA de certains séparateurs actifs).
- **Pont radio** (Heltec V3, alimenté par le Pi), dans le coffret réseau (plastique, ~1 m de la chaudière, à côté d'un switch UniFi et d'une centrale **Verisure qui émet aussi en 868 MHz**). Émettra les trames satellite Frisquet (satellite virtuel, sur demande explicite seulement).
- **Secours** : réutiliser l'identifiant du satellite d'origine (pas d'appairage) ; si la passerelle tombe, on remet les piles dans le vrai satellite.
