# frisquet-tado

Passerelle qui remplace le satellite radio d'une chaudière **Frisquet** (Eco Radio System / Visio, 868 MHz) : la chaudière
reçoit une ambiance et une consigne calculées depuis les thermostats **tado X** de chaque pièce (lus en Matter).

> État : **en développement**, phase d'écoute seule (aucune émission radio). Cahier des charges v1 et maquettes validés.

## Pourquoi

Une chaudière Frisquet ne voit qu'une pièce : celle de son satellite radio sur piles, qui lui envoie toutes les 10 min
ambiance, consigne et mode. Les autres pièces et le programme tado lui sont invisibles. La passerelle se fait passer pour
ce satellite et lui présente une « pièce virtuelle » construite à partir de toutes les pièces tado :

- **pièce cible** = la pièce la plus en retard sur sa consigne tado, parmi celles qui ne sont pas exclues ;
- **consigne envoyée** = la consigne tado de la pièce cible (le programme tado reste la seule source de vérité) ;
- **ambiance envoyée** = consigne − retard de la pièce cible, retard borné ; la chaudière chauffe dès qu'une pièce a froid ;
- **garde-fous** : plus aucun tado → consigne de repli et chaudière au repos régulé ; plus de passerelle → le firmware
  du module radio retombe seul sur un comportement sûr ; secours = remettre les piles du satellite d'origine.

## Architecture

```
 tado X ─────Thread──▶ Apple TV ──Matter──▶ ┌──────────────────────────────┐
 (lecture seule)        (border router)     │ Raspberry Pi 5 · PoE         │
                                            │  app web Node + Svelte       │──▶ écran tactile 5" (kiosk)
 Open-Meteo ─────────── HTTPS ────────────▶ │  mosquitto (MQTT local)      │──▶ navigateurs du réseau
                                            └──────────────┬───────────────┘
                                                           │ MQTT (Wi-Fi)
                                            ┌──────────────▼───────────────┐
                                            │ Heltec V3 · OpenFrisquetVisio│ ──868 MHz──▶ chaudière Frisquet
                                            └──────────────────────────────┘
```

- Matériel : Raspberry Pi 5 2 Go (HAT PoE M.2, Touch Display 2) + Heltec WiFi LoRa 32 V3 sous
  [OpenFrisquetVisio](https://github.com/FreedomNX/OpenFrisquetVisio) (correctif local minimal dans `ofv/`).
- Logiciel : une seule application web (`app/`), Node ≥ 22.18 + TypeScript sans compilation, Fastify + WebSocket,
  Svelte 5, matter.js ; historique en SQLite (prévu en P1).
- Détails : [docs/architecture.md](docs/architecture.md), [docs/materiel.md](docs/materiel.md),
  [docs/matter-tado.md](docs/matter-tado.md), [docs/protocole-frisquet.md](docs/protocole-frisquet.md).

## Maquettes

Écran 720 × 1280 en portrait, même page sur le coffret et depuis le réseau. Maquettes HTML statiques et interactives
(données simulées), chacune avec une colonne de notes et des scénarios à essayer.

| <img src="specifications/maquettes/captures/accueil.png" width="160" alt="Accueil"> | <img src="specifications/maquettes/captures/historique.png" width="160" alt="Historique"> | <img src="specifications/maquettes/captures/reglages.png" width="160" alt="Réglages"> | <img src="specifications/maquettes/captures/diagnostic.png" width="160" alt="Diagnostic"> | <img src="specifications/maquettes/captures/etats.png" width="160" alt="États transverses"> |
|:---:|:---:|:---:|:---:|:---:|
| Accueil | Historique | Réglages | Diagnostic | États transverses |

| Page | Contenu | Ouvrir |
|---|---|---|
| **Accueil** | jauge de l'ambiance envoyée et consigne, état de la chaudière et données Connect (gaz, eau chaude, départ, pression), météo et prévision, pièces avec mini-historique 24 h et retard, modes Auto / Hors gel / Arrêt / Boost ; scénarios écoute seule, pièce muette ou exclue, garde-fou, lien perdu | [accueil.html](https://htmlpreview.github.io/?https://github.com/token-bearer/frisquet-tado/blob/main/specifications/maquettes/accueil.html) |
| **Historique** | 24 h, 7 j, 30 j puis moyennes 12 mois et 2 ans ; courbe par pièce, chaudière ou météo avec lecture au doigt ; consommation de gaz face à la température extérieure | [historique.html](https://htmlpreview.github.io/?https://github.com/token-bearer/frisquet-tado/blob/main/specifications/maquettes/historique.html) |
| **Réglages** | régulation, appairage des tado, recherche d'adresse pour la météo, écran et capteur de présence, code d'accès, réseau avec retour automatique, migration microSD → SSD, sauvegarde par clé USB ou navigateur | [reglages.html](https://htmlpreview.github.io/?https://github.com/token-bearer/frisquet-tado/blob/main/specifications/maquettes/reglages.html) |
| **Diagnostic** | santé des liens (tado, chaudière, MQTT, météo), écart entre l'ambiance vue par la chaudière et l'ambiance calculée, sujets MQTT reçus, journal des événements filtrable | [diagnostic.html](https://htmlpreview.github.io/?https://github.com/token-bearer/frisquet-tado/blob/main/specifications/maquettes/diagnostic.html) |
| **États transverses** | saisie du code depuis le réseau (blocage après 5 essais), veille de l'écran, alerte qui le rallume avec un rétroéclairage pulsé | [etats.html](https://htmlpreview.github.io/?https://github.com/token-bearer/frisquet-tado/blob/main/specifications/maquettes/etats.html) |

En local, ouvrir directement les fichiers de [specifications/maquettes/](specifications/maquettes/) dans un navigateur.
`?seul` affiche l'écran seul (captures ci-dessus).

## Avancement

| Phase | Contenu | Émission 868 MHz |
|---|---|---|
| **P0** · fait | squelette de l'app en simulation, logique de la pièce virtuelle testée | non |
| **Spécifications** · fait | [cahier des charges v1](specifications/00-sommaire.md) et maquettes validés | non |
| **P1** · écoute seule | tado réels en Matter, état chaudière via OFV / MQTT, météo, historique, réglages, installation sur le Pi ; l'ambiance calculée est affichée, pas envoyée | non |
| **P2** · émission | OFV en satellite virtuel, la chaudière suit la pièce virtuelle ; Frisquet Connect émulé | oui, sur demande explicite |
| **P3** · options | sonde extérieure émulée (loi d'eau), export CSV, publication MQTT pour la domotique | oui pour la sonde |

## Organisation du dépôt

| Dossier | Contenu |
|---|---|
| [`app/`](app/) | application web : serveur (`serveur/`), interface Svelte (`web/`), types partagés (`commun/`) |
| [`specifications/`](specifications/00-sommaire.md) | cahier des charges (exigences identifiées REG-, MOD-, GF-, IHM-, CFG-…) et maquettes |
| [`docs/`](docs/architecture.md) | architecture, matériel, protocole radio, Matter / tado, OpenFrisquetVisio |
| [`ofv/`](docs/ofv.md) | correctif local d'OpenFrisquetVisio et script de mise à jour de l'amont |
| [`outils/matter/`](outils/matter/) | lecture des tado X en ligne de commande |
| [`deploiement/pi/`](deploiement/pi/) | installation sur le Pi : service systemd, mosquitto, kiosk |

## Démarrer (simulation, sur le Mac)

```bash
cd app
npm install
npm run dev      # http://localhost:5173 (serveur :8080 + Vite)
npm test         # logique de la pièce virtuelle
```

Sans tado ni chaudière, l'app tourne en simulation (5 pièces, chaudière simulée). Configuration facultative :
`cp .env.example .env` (MQTT, source Matter…).

## Sécurité

- **Aucune émission radio** tant que la phase P2 n'est pas lancée explicitement (`OFV_ECRITURE=0` par défaut).
- Identifiants hors du dépôt : `ofv/secrets.h`, `app/.env`, `outils/matter/.matter-data/` sont ignorés par git ;
  l'identifiant réseau de la chaudière est masqué dans la documentation.
- Interface réservée au réseau local, jamais exposée sur Internet ; actions depuis le réseau protégées par un code.

## Licence

Projet personnel, sans lien avec Frisquet ni tado. Licence [GPL-3.0](LICENSE) (le correctif `ofv/` dérive
d'OpenFrisquetVisio).
