# perso.iot.frisquet

Passerelle remplaçant le satellite radio d'une chaudière Frisquet (Eco Radio System / Visio, 868 MHz) : la chaudière reçoit
une ambiance et une consigne calculées depuis les **thermostats tado X** de chaque pièce.
Réponses et commentaires **en français**, denses et techniques, sans sur-ingénierie.

## Règles impératives

- **Aucune nouvelle émission sur 868 MHz** sans demande explicite de l'utilisateur. Seule émission autorisée (2026-12-04) :
  le **Connect virtuel** d'OFV (association, lectures de la mémoire chaudière ; écrit la zone seulement sur commande).
  Côté app : `OFV_ECRITURE=0` par défaut ; côté OFV : satellite Z1 physique, sans sonde ni satellite virtuel, écrasement OFF.
- Avant toute émission : antenne 868 MHz branchée sur l'IPEX du Heltec (pas d'émission sans antenne).
- Ne jamais committer d'identifiants : `ofv/secrets.h`, `app/.env`, `outils/matter/.matter-data/` sont ignorés par git.
- Ne pas modifier la logique radio (OFV) sans raison explicite ; modifications minimales.
- Un décodage non confirmé par une capture corrélée (note + trame) est présenté comme **hypothèse**.
- Git flow : on travaille sur **`develop`**, fusion `develop → main` quand c'est validé.

## Architecture (2026-11-29)

**Raspberry Pi 5** (PoE, écran tactile 5", coffret réseau) + **Heltec V3** sous **OpenFrisquetVisio** relié en Wi-Fi/MQTT.
Une seule **application web** (`app/`) : source des pièces (Matter tado X ou simulation) → logique « pièce virtuelle » +
garde-fou → MQTT vers OFV ; interface servie en kiosk sur l'écran et accessible depuis le réseau.
Détails : [docs/architecture.md](docs/architecture.md). Ancienne carte maison et sniffer : tag `archive/carte-passerelle`.

| Dossier | Contenu |
|---|---|
| `app/` | application Node ≥ 22.18 + TypeScript (exécuté sans compilation) + Svelte 5 / Vite |
| `app/serveur/` | `index.ts` (Fastify, API, WebSocket), `magasin.ts` (état), `piece-virtuelle.ts`, `reglages.ts`, `base.ts` (SQLite) (+ tests), `ofv.ts` (MQTT), `sources/` |
| `app/commun/types.ts` | types partagés serveur ↔ interface |
| `app/web/` | interface Svelte (pages conçues à 720 × 1280 portrait, réduites par `zoom` ailleurs ; `?coffret` = écran du kiosk) |
| `ofv/` | firmware du Heltec : correctif local + script de mise à jour de l'amont ([docs/ofv.md](docs/ofv.md)) |
| `outils/matter/` | test de lecture des tado X (`lire_thermostat.mjs`), fabric « frisquet » déjà appairé |
| `deploiement/pi/` | procédure (README), `installer.sh` (Pi), `deployer.sh` (Mac), service systemd, mosquitto, kiosk |
| `specifications/` | cahier des charges v1 validé (questions tranchées dans `99-questions-ouvertes.md`), maquettes HTML dans `maquettes/` |
| `docs/` | architecture, matériel, protocole radio, Matter/tado, OFV |

## Commandes

```bash
# Application (depuis app/)
npm install
npm run dev        # serveur :8080 (rechargement auto) + Vite :5173 avec proxy → http://localhost:5173
npm test           # tests node:test de la logique
npm run check      # svelte-check (types TS + Svelte)
npm run build && npm start   # interface compilée servie par le serveur → http://localhost:8080
cp .env.example .env         # facultatif : MQTT, source Matter, dossier des données…

# Test Matter (depuis outils/matter/)
node lire_thermostat.mjs lister | suivre

# Firmware Heltec : voir docs/ofv.md
ofv/maj_ofv.sh && cd ofv/OpenFrisquetVisio && pio run -e heltec_v3_usb -t upload
```

Aperçu dans le navigateur intégré : `.claude/launch.json` (`app-dev` sur 5173, `app` sur 8080, `pi-tunnel` = interface
du Pi après `ssh -6 … -L 18080:localhost:8080 -N pi@frisquet.local`, vue comme l'écran du coffret : pas de code demandé).

## État et suite

- Référence : **cahier des charges v1 validé** dans [specifications/](specifications/00-sommaire.md) (identifiants REG-, MOD-,
  GF-, IHM-, CFG-, DON-, EXP-…). Tout développement s'y rattache.
- Fait (P0) : squelette de l'app en simulation (5 pièces, chaudière simulée), logique pièce virtuelle testée, écran d'accueil.
- Fait : cahier des charges et les 5 maquettes validés (`specifications/maquettes/`, captures dans le README).
- **P1 (écoute seule)**, en 6 lots commités un par un :
  - ✅ lot 1, logique : pièce cible et sa consigne tado, repli 20 °C (REG-02 à 05), exclusion (REG-02b), valeurs
    aberrantes (GF-03), modes Auto / Hors gel / Arrêt / Boost et reprise après coupure (MOD-01 à 07), réglages JSON
    (DON-04) ; API `/api/mode`, `/api/boost`, `/api/reglages`, `/api/pieces/:id/exclusion` ; interface provisoire ;
  - ✅ lot 2, persistance : `base.ts`, SQLite (`node:sqlite`, `app/donnees/frisquet.db`) en format long (sujet, grandeur),
    1 lot par minute, détail 30 j puis moyennes horaires min / max 2 ans, journal 1 an (DON-01 à 03, DON-06) ;
    API `/api/historique?sujet&debut&fin&pas`, `/api/journal?categorie&gravite&avant&limite` ;
  - ✅ lot 3, sources réelles : `sources/matter.ts` (contrôleur matter.js en lecture seule, cache lu toutes les 5 s,
    mesure datée seulement si le nœud est connecté ; noms des pièces dans les réglages, CFG-05), `sources/meteo.ts`
    (Open-Meteo 15 min, position dans les réglages, périmée après 1 h, EXT-01, EXT-02), `ofv.ts` en écoute avec sujets
    reçus / attendus et perte du lien MQTT au journal (OFV-01, OFV-02). Seul le tado du Bureau (`peer1`) est appairé, les 4 autres restent à appairer ;
  - ✅ lot 4, interface d'après les maquettes (`web/src/pages/`) : Accueil, Historique, Diagnostic (+ `/api/systeme`),
    Réglages (appairage / retrait Matter, recherche d'adresse BAN), veille et alerte de l'écran du coffret (`?coffret`
    dans l'URL du kiosk, PG-05) ; code d'accès, réseau, stockage et sauvegarde en lecture seule jusqu'aux lots 5 et 6 ;
  - ✅ lot 5, sécurité réseau (`serveur/acces.ts`, `donnees/acces.json`) : code 4 à 6 chiffres haché (scrypt), jeton
    d'appareil en cookie 90 jours, attente d'1 min après 5 codes faux, journal ; actions protégées sauf depuis localhost
    (écran du coffret) ; `X-Forwarded-For` cru seulement depuis la machine (proxy Vite) ; sans code défini, les actions
    réseau sont refusées ; saisie du code (PG-05) et rubrique Code d'accès (création / changement depuis le coffret) ;
  - ✅ en avance sur le lot 6, sauvegarde (`serveur/sauvegarde.ts`, EXP-06) : archive `.tar.gz` (manifeste, réglages,
    code haché, base par `VACUUM INTO`, `.matter-data`), option sans historique, code demandé à chaque fois même sur le
    coffret, import vérifié (format, version, liens refusés, intégrité SQLite) puis remplacement après arrêt propre et
    redémarrage (systemd sur le Pi ; en dev, écriture dans `app/.redemarrage.js`, importé et donc surveillé par `node --watch`), état d'avant gardé
    dans `donnees/avant-import/` (retour arrière) ; 5 tado appairés et lus en réel ;
  - lot 6, Pi : ✅ installation (`deploiement/pi/` : flash par USB-C en mode RPIBOOT, système sur **NVMe**, `installer.sh`
    en sudo sur le Pi, `deployer.sh` depuis le Mac, `ssh pi@frisquet.local` avec `~/.ssh/id_ed25519_frisquet`), service
    systemd, kiosk Chromium `?coffret`, tactile natif, veille qui coupe le rétroéclairage (`serveur/ecran.ts`, `/api/ecran` local) ; les 5 tado sont lus par le Pi (seul contrôleur Matter actif, ne plus
    lancer `app-dev-matter` sur le Mac). ✅ Stockage simplifié : NVMe seul, microSD de secours, DON-09 et 10 abandonnés ;
    ✅ sauvegarde sur clé USB depuis le coffret (`serveur/usb.ts`, CFG-07) : montage udisks le temps de l'opération
    (règle polkit), montage automatique du panneau désactivé ; ✅ réseau et heure en lecture seule (CFG-04 simplifié, réservation DHCP sur
    la box). Reste : capteur de présence (CFG-02b).
    ✅ OFV raccordé au broker du Pi (compte `ofv`, ACL : l'app en lecture seule, voir docs/ofv.md) : ambiance et consigne Z1 reçues.
  - **Critère de fin de P1** (7 jours d'affilée sans trou) : chauffe réelle (`etatChaudiere` frais < 15 min, « Chauffage » = 1)
    et pièces muettes historisées depuis le 2026-12-04, comparées à la demande calculée dans l'Historique ; carte
    « Fin de l'écoute seule » au Diagnostic (`/api/continuite` : créneaux de 15 min, accord, série). Premier jour possible : 2026-12-05.
- À faire **P2 (émission, sur demande explicite)** : envoi ambiance / consigne / mode confort permanent (REG-07, OFV-03),
  republication 5 min (OFV-05), correctif OFV de repli après 30 min sans message (GF-04, OFV-06), procédure de secours (EXP-07).
- ✅ Frisquet Connect émulé (CON-01 à 04, avancé de P2, 2026-12-04) : antenne branchée, OFV en « Connect virtuel » associé à la
  chaudière ; tuiles Gaz hier (kWh), Eau chaude, Départ, Pression à l'Accueil, carte Connect au Diagnostic, départ et pression
  historisés ; gaz par jour (veille MQTT) et par mois (portail OFV, `OFV_PORTAIL_MDP` dans `app/.env`) dans l'Historique.
- **P3** : sonde extérieure émulée (EXT-03), export CSV, publication MQTT pour la domotique.
- Hypothèses radio ouvertes et historique des captures : [docs/protocole-frisquet.md](docs/protocole-frisquet.md).

## Matériel et données de référence

- Matériel (Pi 5 2 Go, HAT PoE M.2 (C), Touch Display 2, Heltec V3, alimentation) : [docs/materiel.md](docs/materiel.md).
- tado X par Matter (clusters exposés, résolution 0,01 °C, pas de demande de chauffe par pièce) : [docs/matter-tado.md](docs/matter-tado.md).
- Radio : 868,96 MHz, FSK 25 kbit/s, déviation 50 kHz, NetworkID `XX XX XX XX`, CRC-16 CCITT init `0x1D0F` xorout `0xFFFF`.

## Conventions

- Français pour commentaires, doc et messages.
- Poste de l'utilisateur sous **macOS** : donner les raccourcis avec **⌘** (⌘S, ⌘Z…), pas Ctrl.
- Guidage pas à pas : une étape par message, terminée par un **bouton « Fait »** ; vérifier le résultat avant l'étape suivante.
- Modifications minimales, pas de framework inutile. Secrets hors du dépôt.
