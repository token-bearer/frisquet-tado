# frisquet-tado

Passerelle qui remplace le satellite radio d'une chaudière **Frisquet** (Eco Radio System / Visio, 868 MHz) : la chaudière
reçoit une ambiance et une consigne calculées depuis les thermostats **tado X** de chaque pièce (lus en Matter).

- Matériel : Raspberry Pi 5 (PoE, écran tactile 5") + Heltec WiFi LoRa 32 V3 sous
  [OpenFrisquetVisio](https://github.com/FreedomNX/OpenFrisquetVisio), reliés en MQTT.
- Logiciel : une application web Node + TypeScript + Svelte 5 (`app/`), en kiosk sur l'écran et accessible depuis le réseau.
- Cahier des charges : [specifications/](specifications/00-sommaire.md) ; architecture et notes techniques : [docs/](docs/architecture.md).
- État : en développement, phase d'écoute seule (aucune émission radio).

Projet personnel, sans lien avec Frisquet ni tado. Licence [GPL-3.0](LICENSE) (le correctif `ofv/` dérive d'OpenFrisquetVisio).
