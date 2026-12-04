# OpenFrisquetVisio sur Heltec V3 (pont radio)

Firmware amont [FreedomNX/OpenFrisquetVisio](https://github.com/FreedomNX/OpenFrisquetVisio), PlatformIO.

```bash
brew install platformio                        # une fois
cp ofv/secrets.example.h ofv/secrets.h         # une fois, puis renseigner (Wi-Fi, mot de passe portail…)
ofv/maj_ofv.sh                                 # clone / pull + réapplique ofv/ofv-local.patch + copie secrets.h
cd ofv/OpenFrisquetVisio && pio run -e heltec_v3_usb -t upload    # USB /dev/cu.usbserial-0001 (~8 min la 1re fois)
pio device monitor -e heltec_v3_usb            # journal série
```

- `ofv/OpenFrisquetVisio/` = clone amont, **ignoré par git** ; on ne versionne que `ofv/ofv-local.patch`, `ofv/maj_ofv.sh`,
  `ofv/secrets.example.h`.
- Correctif local (`ofv-local.patch`) : `src/Config.cpp` lit ses **valeurs par défaut** dans `include/secrets.h` (`OFV_WIFI_SSID`,
  `OFV_WIFI_PASS`, `OFV_HOSTNAME`, `OFV_PORTAL_PASS`, `OFV_MQTT_HOST`, `OFV_NETWORK_ID`, `OFV_USE_SATELLITE_Z1`) ; `platformio.ini`
  gagne l'environnement `heltec_v3_usb` (téléversement USB ; l'amont téléverse en OTA vers 192.168.1.184) ;
  **écran OLED** (l'amont le désactive) : `src/EcranLocal.{h,cpp}` (page d'état toutes les 5 s : IP, ambiance/consigne Z1, mode,
  état chaudière, heure chaudière du dernier échange décodé ; lecture seule), branché dans `App.h`/`App.cpp`, accès
  `FrisquetManager::zone1()` ajouté. Lignes locales marquées `// local perso.iot.frisquet`.
- Ces défauts ne s'appliquent que si la clé est **absente de la NVS** : une valeur saisie dans le portail l'emporte ; pour revenir au
  `.h`, effacer la flash (`pio run -e heltec_v3_usb -t erase`) puis reflasher.
- **Mise à jour** : `ofv/maj_ofv.sh`. Si `git apply` échoue (amont modifié), corriger à la main dans le clone puis régénérer
  le correctif avec la commande en tête de `ofv/maj_ofv.sh` (`add -N` des fichiers nouveaux puis `diff` des 7 fichiers).
- **Écoute seule vérifiée dans le code (commit `9bb6063`)** : satellite Z1 **physique**, sans Connect, sans sonde, sans satellite
  virtuel, écrasement OFF, MQTT désactivé (`OFV_MQTT_HOST ""`) → aucune émission. Émettent : écrasement ON, Connect actif, sonde,
  satellite virtuel, boutons d'association, outils portail « Envoi trame radio » / « Lecture » / « Scan mémoire ».
  **À revérifier après chaque mise à jour amont** avant de flasher.
- **Connect virtuel actif depuis le 2026-12-04** (demande explicite, antenne sur l'IPEX ; portail : Frisquet Connect =
  « Connect virtuel », association « Partenaire › Ajouter › Connect » puis « Associer le Connect »). Vérifié dans le code :
  émet l'association, puis des **lectures** (date au démarrage ; températures 3 fois par 10 min à :03, :06, :08 ; consommations
  et mode ECS toutes les heures). N'**écrit** la zone 1 (bloc `A154` : confort, réduit, hors gel, mode, programmation) que sur
  une commande (portail ou `/set` MQTT) : `programmeLocal()` est faux en source Connect, pas de bascule automatique. Le
  satellite Z1 physique reste écouté (`Satellite.cpp`). `z1/pilotage` passe à `online` : les `/set` de zone sont acceptés,
  d'où l'ACL (app en lecture seule). Le portail « Connect physique — écoute passive » ne sert qu'avec une vraie box Connect.
- **MQTT actif depuis le 2026-12-04** (portail : hôte `frisquet.local`, résolu par mDNS, port 1883, compte `ofv`, base `frisquet`).
  Vérifié dans le code (`9bb6063`) : avec le satellite physique, OFV s'abonne aux commandes `z1/mode`, `temperatureConsigne`,
  `boost`, `thermostat`, `temperatureConfort|Reduit|HorsGel|Boost` `/set`, toutes ignorées tant que `pilotageDisponible()` est
  faux (écrasement OFF) ; `temperatureAmbiante/set` n'existe qu'en satellite virtuel, `chaudiere/modeECS/set` qu'avec Connect.
  ⚠️ **Exception : `z1/ecrasementConsigne/set` = `ON` active l'écrasement (émission) sans autre garde.** Parade côté broker
  (`deploiement/pi/mosquitto.acl`) : seul le compte `ofv` écrit sous `frisquet/`, l'application (`frisquet`) est en lecture
  seule ; testé : écriture de l'app refusée (« Not authorized »), compte inconnu refusé.
- Portail : `http://frisquet-ofv.local/` (`192.168.0.145`, mot de passe `OFV_PORTAL_PASS`), journaux radio dans « Logs ».
- **Gaz mois par mois** (CON-03) : pas publié en MQTT, seulement dans `GET /api/dashboard` du portail (`boiler.monthlyConsumption`
  et `previousYearConsumption` : `heating` et `hotWater`, 12 valeurs en kWh, janvier → décembre). L'app s'y connecte toutes
  les heures (`POST /login`, champ `password`, cookie `ofv_session` de 12 h ; le portail garde 4 sessions, 5 échecs = 30 s de
  blocage). `year` et `month` valent `null` si OFV a lu avant d'être à l'heure : l'app prend alors l'année locale. Vérifié le
  2026-12-04 : la somme des mois 2026 (3980 kWh de chauffage) égale `consommationAnnuelleChauffage`.
- Mesures chaudière (ECS, corps de chauffe, fumées, pression, puissances, consommation gaz, temp. extérieure) : **uniquement via le
  module Connect** (`Connect.cpp`, lectures `0x79E0`/`0x79F2`/`0x7A18`…), actif (émet, association « Partenaire > Ajouter > Connect »
  sur la chaudière, id `0x7E`) ou passif (écoute d'une vraie box Connect — absente ici). Le satellite n'échange que le bloc `A029` ;
  le satellite virtuel lit en plus le corps de chauffe (`0xA05E`, émission). Temp. extérieure : aussi via la sonde (émulée = émission).

## Interface MQTT utilisée par l'application

Base `frisquet/` (réglable dans le portail). Relevé dans le code amont (`src/Frisquet/*.cpp`). **Vus sur le broker le 2026-12-04**
(états retenus, satellite physique) : `z1/temperatureAmbiante`, `z1/temperatureConsigne`, `z1/ecrasementConsigne` (OFF),
`z1/pilotage` (offline), `z1/boost`, `z1/regime`, `z1/thermostat`, `chaudiere/etatChaudiere`, `chaudiere/anomalieChaudiere`,
`chaudiere/temperatureECS` (`None`, lu comme absent par l'app), `openFrisquetVisio/availability`, `z1/mode`.
`chaudiere/modeFonctionnement` n'est plus publié par l'amont : remplacé par `chaudiere/etatChaudiere` (« Chauffage »,
« Chauffage ECS », « Veille » ; « Fonctionnement » sans Connect). **Avec le Connect (2026-12-04, 1ʳᵉ lecture)** :
`z1/temperatureDepart` 27,7 et `z1/temperatureConsigneDepart` 26,8 °C, `chaudiere/temperatureCDC` 74,2, `…/temperatureECS`
68,9, `…/temperatureFumees` 27,65 °C, `…/puissanceInstantaneeChauffage` 7 et `…ECS` 0 kW, `…/pression` 1,3 bar,
`…/consommationChauffage` 44 et `…ECS` 7 kWh (veille), `…/consommationAnnuelleChauffage` 3980 et `…ECS` 1307 kWh,
`…/modeECS` « Eco Horaires ». **Hypothèse** : départ Z1 (≈ 28 °C) très en dessous du corps de chauffe (74 °C) → zone 1 sur
circuit mélangé ; à confirmer. Sonde extérieure : jamais publiée (pas de sonde, valeur 129 = absente).

| Sujet | Sens | Contenu |
|---|---|---|
| `frisquet/z1/temperatureAmbiante` | OFV → app | ambiance zone 1 |
| `frisquet/z1/temperatureConsigne` | OFV → app | consigne zone 1 |
| `frisquet/z1/mode` | OFV → app | mode zone 1 |
| `frisquet/chaudiere/etatChaudiere` | OFV → app | état chaudière (« Chauffage », « Chauffage ECS », « Veille »…) |
| `frisquet/chaudiere/temperatureECS`, `…/temperatureCDC`, `…/temperatureFumees`, `…/pression`, `…/puissanceInstantanee{Chauffage,ECS}`, `…/consommation{Chauffage,ECS}`, `…/modeECS` | OFV → app | mesures du module Connect (CON-02) |
| `frisquet/z1/temperatureDepart`, `frisquet/z1/temperatureConsigneDepart` | OFV → app | départ zone 1 et sa consigne (Connect) |
| `frisquet/sondeExterieure/temperatureExterieure` | OFV → app | température extérieure |
| `frisquet/z1/temperatureAmbiante/set` | app → OFV | ambiance « pièce virtuelle » (**satellite virtuel seulement → émission 868 MHz**) |
| `frisquet/z1/temperatureConsigne/set`, `frisquet/z1/mode/set` | app → OFV | consigne, mode (idem) |
| `frisquet/sondeExterieure/temperatureExterieure/set` | app → OFV | température Open-Meteo (sonde émulée → émission) |

Les sujets `…/set` ne servent qu'une fois OFV en satellite virtuel / sonde émulée, c'est-à-dire **avec émission** :
à activer seulement sur demande explicite, antenne 868 MHz branchée.
