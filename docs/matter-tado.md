# Thermostats tado X par Matter

Source des données de pièce de l'application : température et consigne de chaque tado X, lues par un contrôleur
matter.js (fabric « frisquet ») partagé en multi-admin depuis Apple Home.

- Contrôleur **Matter** (multi-admin, partagé depuis Apple Home ; Apple TV 4K = Thread Border Router) : lit température de pièce + consigne courante de chaque thermostat tado X
  (cluster `Thermostat` : `LocalTemperature`, `OccupiedHeatingSetpoint` — exposition exacte par tado à vérifier).
- Accès Thread vérifié le 2026-11-18 depuis le Mac : route `fdc4:5c8c:93fc::/64` apprise via l'Apple TV (« Salon »),
  services `_matter._tcp` visibles, un appareil Thread répond au ping6 (0,25–2,2 s : appareil sur pile → s'abonner, ne pas interroger).
  Test de lecture depuis le Mac avec matter.js 0.18 (`outils/matter/lire_thermostat.mjs`, nouvelle API `ServerNode` + `peers.commission`) ;
  python-matter-server = Linux.
- Maison (2026-11-18) : **5 accessoires « Thermostat »**, un par pièce (Bureau, Couloir, 3 chambres). Consignes identiques à l'app tado
  (20,0 ; Couloir 19,0). Températures affichées arrondies au 0,5 °C dans Maison (tado : 19,9 / 19,3 / 18,3 / 19,1 / 18,6 →
  Maison : 20,0 / 19,5 / 18,5 / 19,0 / 18,5) ; la résolution réelle de `LocalTemperature` (0,01 °C en Matter) est à vérifier.
  Maison distingue « en chauffe » (orange) / « réglée sur » (noir), mais ce n'est **pas** exposé en Matter (voir ci-dessous).
- **Appairage multi-admin réussi le 2026-11-18** (matter.js, fabric « frisquet », nœud `peer1`, ~20 s ; attestation acceptée sans
  magasin PAA, avertissements seulement). L'accessoire « Thermostat » de Maison est un **tado Wireless Temperature Sensor X** :

  | Endpoint | Cluster | Attributs exposés |
  |---|---|---|
  | 0 | `powerSource` (pile, `batChargeLevel` 0 = OK), `icdManagement` | ICD SIT, `idleModeDuration` = 120 s |
  | 1 | `thermostat` (rév. 9, chauffage seul) | `localTemperature` (**0,01 °C** : 1998 = 19,98), `occupiedHeatingSetpoint` (2000), `systemMode` 4 = Heat, limites 5–30 °C, commande `SetpointRaiseLower` |
  | 2 | `relativeHumidityMeasurement` | `measuredValue` 5950 = 59,5 % |

  **Absents** : `thermostatRunningState`, `piHeatingDemand` → pas de demande de chaleur par pièce ; la passerelle calcule le déficit
  (consigne − température) elle-même. Température au centième : pas d'arrondi au 0,5 °C côté Matter (c'est l'affichage de Maison).
- Suivi par abonnement (2026-11-18, Bureau) : température et humidité remontées toutes les ~1–2 min (variations de 0,01 °C / 0,1 %) ;
  consigne changée **dans l'app tado** (20 → 21) reçue à 14:38:42, **dans Maison** (21 → 20) reçue à 14:40:58, délai < 1 min
  dans les deux cas → le programme et les changements tado passent bien par Matter.

## Outil de test `outils/matter/lire_thermostat.mjs`

```bash
cd outils/matter && npm install                 # Node ≥ 22
node lire_thermostat.mjs appairer 12345678901   # code : Maison > thermostat > Réglages > « Activer le mode d'appairage »
node lire_thermostat.mjs lister                 # nœuds appairés et clusters par endpoint
node lire_thermostat.mjs suivre                 # température, consigne, humidité + changements horodatés
```

`outils/matter/.matter-data/` (certificats du fabric « frisquet », nœuds appairés) est ignoré par git : ne jamais le committer.
Le script est en lecture seule (aucune écriture d'attribut, aucune commande). Retirer le contrôleur d'un thermostat :
Maison > thermostat > Réglages > Appareils et services associés.

**Dans Maison**, la passerelle apparaît comme **« Inconnu », icône grise** (constaté le 2026-11-30 sur le Bureau) : Maison
ignore le libellé du fabric (« frisquet ») et ne reconnaît que les identifiants de fabricant officiels ; la passerelle
utilise l'identifiant de test de matter.js (0xFFF1). Nom et icône ne sont pas réglables sans identifiant attribué par la CSA.

**Passage sur le Pi** : l'appairage tient dans `.matter-data/` (clés du fabric, identité, nœuds) ; le copier sur le Pi
(`MATTER_STOCKAGE`) ou passer par l'export (EXP-06) suffit, sans réappairer. Une seule passerelle active à la fois avec
ce dossier. À vérifier au lot 6 : la route IPv6 vers Thread annoncée par l'Apple TV doit être acceptée par Linux.
