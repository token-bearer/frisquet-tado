# Architecture (révision du 2026-11-29)

Remplace la carte passerelle maison (ESP32-S3 + SX1262 + RP2350, archivée sous le tag `archive/carte-passerelle`).

```
 tado X (×5, Thread)                 Raspberry Pi 5 (PoE, coffret réseau)                       Heltec V3
 ─────────────────── Matter ──►  ┌──────────────────────────────────────────┐   MQTT (Wi-Fi)  ┌─────────────────┐  868 MHz
 Apple TV = Border Router        │ app/ : un seul processus Node            │ ◄─────────────► │ OpenFrisquetVisio│ ◄──────► chaudière
                                 │  • source pièces (Matter / simulation)   │  frisquet/#     │ (satellite Z1)   │
                                 │  • logique « pièce virtuelle » + garde-fou│                 └─────────────────┘
                                 │  • liaison OFV (MQTT)                    │
                                 │  • API REST + WebSocket + interface web  │──► Chromium kiosk (Touch Display 2)
                                 └──────────────────────────────────────────┘──► navigateurs du réseau (:8080)
                                   mosquitto (broker local)
```

## Rôles

- **tado X** : seule source des températures et consignes de pièce (cluster `thermostat`, abonnement Matter). Les têtes
  thermostatiques ne sont pas une source. `app/serveur/sources/matter.ts` (`SOURCE_PIECES=matter`) : contrôleur matter.js
  en lecture seule sur le fabric « frisquet », cache local lu toutes les 5 s, mesure datée seulement quand le nœud est
  connecté (sinon la pièce passe muette). Noms des pièces dans les réglages (`noms`). Détails : [matter-tado.md](matter-tado.md).
- **Météo** (`app/serveur/sources/meteo.ts`) : Open-Meteo toutes les 15 min (actuel, 12 h, aujourd'hui et demain), position
  dans les réglages arrondie à 2 décimales ; sans réponse depuis 1 h : signalée, dernière valeur gardée (EXT-01, EXT-02).
  Historisée en `meteo.exterieur` ; aucun effet sur la régulation.
- **Pièce virtuelle** (`app/serveur/piece-virtuelle.ts`) : pièce cible = la plus en retard sur sa consigne tado parmi les
  pièces non exclues ; consigne envoyée = consigne tado de la cible, ambiance = consigne − retard borné [−3 ; +5], arrondi
  au 0,1. Pièce muette (30 min) ignorée, valeur aberrante rejetée ; plus aucune pièce : **garde-fou**, consigne de repli
  (20 °C) et ambiance = consigne. Modes Auto / Hors gel / Arrêt / Boost. Réglages et mode dans `app/donnees/reglages.json`
  (cahier 2.1 à 2.3, DON-04).
- **OpenFrisquetVisio** sur le Heltec : parle à la chaudière ; l'app lit son état et, plus tard, lui envoie l'ambiance par
  `frisquet/z1/temperatureAmbiante/set` (satellite virtuel = **émission**, désactivée par défaut : `OFV_ECRITURE=0`).
  L'app garde chaque sujet reçu (valeur, heure ; « jamais » pour un attendu) et note la perte du lien MQTT.
  Sujets : [ofv.md](ofv.md).
- **Accès réseau** (`app/serveur/acces.ts`) : lecture libre ; actions (mode, boost, réglages, pièces) protégées par un
  code de 4 à 6 chiffres haché (scrypt) dans `app/donnees/acces.json`, jeton d'appareil en cookie 90 jours, attente d'1 min
  après 5 codes faux. L'écran du coffret (localhost) n'en a pas besoin ; le code se crée et se change depuis lui seul.
- **Sauvegarde** (`app/serveur/sauvegarde.ts`, EXP-06) : export / import manuel d'une archive `.tar.gz` (manifeste,
  réglages, code haché, base SQLite, dossier Matter) ; code demandé à chaque fois ; import vérifié puis appliqué app arrêtée,
  redémarrage, état d'avant gardé dans `app/donnees/avant-import/` jusqu'au prochain import.
- **Interface** : une seule application web, servie par le même processus ; kiosk sur l'écran 5" (720 × 1280 portrait),
  accessible depuis le réseau. Maquettes : [specifications/maquettes/](../specifications/maquettes/accueil.html).
- **Secours** : le satellite d'origine garde son identifiant ; si la passerelle tombe, on remet ses piles.

## Pistes

- **Sonde extérieure par Open-Meteo** : l'app interroge
  `api.open-meteo.com/v1/forecast?latitude=…&longitude=…&current=temperature_2m` toutes les 15 min (coordonnées arrondies à
  2 décimales), borne la valeur et la publie sur `frisquet/sondeExterieure/temperatureExterieure/set`. OFV la renvoie à la
  chaudière toutes les 10 min (bloc `A029`, aujourd'hui `050A` = pas de sonde). Garde-fou : pas de réponse > 1 h → valeur
  prudente (5 °C) signalée à l'écran. ⚠️ Sonde émulée = association sur la chaudière + **émission 868 MHz** : sur demande
  explicite seulement. La chaudière passe alors en **loi d'eau** (courbe à régler).
- **Mesures chaudière / consommation gaz** (pas d'entrée Gazpar) : via l'émulation Frisquet Connect d'OFV (ECS, corps de
  chauffe, fumées, pression, gaz). ⚠️ Émission + association « Partenaire > Ajouter > Connect » : sur demande explicite.
- **Historique et journal** (`app/serveur/base.ts`) : SQLite `app/donnees/frisquet.db` (WAL), une ligne par sujet
  (pièce, `chaudiere`, `meteo`) et grandeur, écrite par lot chaque minute ; heures complètes agrégées (moyenne, min, max),
  purge quotidienne : détail 30 j, horaire 2 ans, journal 1 an (cahier DON-01 à 03, DON-06). Lecture par
  `/api/historique` (seaux de `pas` ms) et `/api/journal`.

## Développer sans le Pi

Tout tourne sur le Mac : `SOURCE_PIECES=simulation` (5 pièces simulées, valeurs du 18/11), chaudière simulée sans
`MQTT_URL`. Avec un broker (`brew install mosquitto`) et OFV configuré dessus (`OFV_MQTT_HOST`), l'état réel de la
chaudière remonte en écoute seule. matter.js tourne aussi sur le Mac (Thread joignable via l'Apple TV, vérifié le 18/11).
