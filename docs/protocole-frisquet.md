# Protocole radio Frisquet (Eco Radio System / Visio, 868 MHz)

Synthèse des captures du 18–19/11/2026 (sniffer Heltec V3 en réception seule) et de la comparaison avec OpenFrisquetVisio.
Le sniffer (`frisquet_sniffer/`) et `tools/analyse_log.py` sont **archivés** :
`git checkout archive/carte-passerelle -- frisquet_sniffer tools` pour les ressortir.
Un décodage non confirmé par une capture corrélée (note + trame) reste une **hypothèse**.

## Paramètres radio validés

| Paramètre | Valeur |
|---|---|
| Fréquence | **868,96 MHz** |
| Modulation | FSK 25 kbit/s, déviation 50 kHz |
| Bande RX | 250 kHz (arrondie par RadioLib) |
| Préambule | court (`preambleLength = 4`) ; fin de préambule vue : `55 55 54` |
| Synchro | `YY YY YY YY` dans le firmware actuel = **NetworkID réel `XX XX XX XX` décalé d'un bit** (capture en retard d'un bit, voir « cadrage réel »). `FF FF FF FF` → bruit seul ; `55 55` → trames avec décalage aléatoire de 2 bits |
| Paquet | longueur fixe 64 octets, CRC matériel désactivé (vérifié en logiciel) |
| RSSI | non fiable (trames réelles à −103/−108 dBm) : **ne pas filtrer sur le RSSI** |

## Protocole — cadrage réel (référence : OpenFrisquetVisio)

Comparaison du 2026-11-19 avec [FreedomNX/OpenFrisquetVisio](https://github.com/FreedomNX/OpenFrisquetVisio) (émulation Connect /
satellite / sonde sur Heltec SX1262, commit `9bb6063`). **Notre capture est décalée d'un bit** : la vraie synchro est le
**NetworkID `XX XX XX XX`** (= `YY YY YY YY` décalé d'un bit, retrouvé aussi dans la mémoire chaudière en `0x791A`). En décalant nos
64 octets d'un bit vers la droite, **toutes nos trames (5 types) passent le CRC standard du projet** → cadrage confirmé :

`longueur | dest | émetteur | idAssociation | idMessage | idReception | type | données | CRC16`

- **CRC** : CRC-16 CCITT, init `0x1D0F`, poly `0x1021`, **xorout `0xFFFF`**, sur longueur + données (= CRC matériel SX126x
  `setCRC(2, 0x1D0F, 0x1021, true)`). Nos « inits propres au type » n'étaient que l'effet du décalage.
- **Adresses** : chaudière `0x80` (ou `0x84`), satellite zone 1 `0x08` (Z2/Z3 suivants), Connect, sonde extérieure. idAssociation `0xCB`.
- **idMessage** +4 par échange ; la réponse reprend le même id avec **idReception | `0x80`** (accusé) → notre « seq + 1 ».
- **Types** : `0x03` READ (adresse mot + nombre de mots), `0x17` INIT (lecture + écriture en un échange), `0x41` association.
- **Températures** : int16 signé **÷ 10** (nos « ÷ 20 » = même valeur vue décalée). **Tous les « × 2 » disparaissent.**

| Notre trame (vue décalée) | Trame réelle |
|---|---|
| SAT `2F` (26) | `80 08 CB id 01 17` INIT : lit `A029` × `0x15` mots, écrit `A02F` × 4 mots (8 octets) = **ambiance, consigne, `00`, mode, options** |
| SATC `23` (20) | INIT : lit `A029`, écrit `A02F` × 1 mot = **ambiance seule** |
| CHA `62` (52) | réponse `08 80 CB id 81 17` : bloc `A029` (42 octets) = temp. ext. (`050A` = 129,0 → pas de sonde), `00 00`, **date `YY MM DD hh mm ss` BCD**, **état chaudière**, **jour semaine**, Z1 ambiance, consigne, `00`, mode, 4 octets « inconnus » (= nos B reçu / X), Z2, Z3 (`04F6` = 127,0 → zone absente) |
| `15` (13) / `6E` (58) | **READ** `0x791A`, `0x7932`, `0x794A` × `0x18` mots, à 01:05 ; `0x791A` = NetworkID `XX XX XX XX`, `CB 00 CB 08` (association) |

- **État chaudière** (octet après la date) : bit `0x08` **fonctionnement** (chauffe), `0x04` arrêt chauffage, `0x01` anomalie → notre [18] `10`.
- **Mode satellite** (octet 4 de `A02F`) : `0x20` auto, `0x01` confort, `0x02` dérogation, `0x10` hors gel, `0x40` boost, **`0x04` état
  interne effacé ~3 h après un changement puis remis seul** (exactement notre bit `0x08`). Valeurs : `24` réduit auto, `25` confort auto,
  `23` dérogation confort (notre « manuel présence »), `22` dérogation réduit, `05` confort permanent, `00` réduit permanent.
- **Apport de nos captures** non documenté par le projet : le mot « options » `A02F`+3 (notre B) **reprend la valeur X** renvoyée par la
  chaudière (le projet envoie `0000`) et X évolue comme une consigne d'eau régulée (plancher 19,8 °C = `00C6`, valeur par défaut du projet).
- Le projet confirme : cycle satellite de 10 min **calé sur l'heure chaudière** (Z1 de `HH:x0:30` à `HH:x0:54`), envoi immédiat sur
  changement local, lecture de l'heure en `0xA02B`, température corps de chauffe en `0xA05E`.

Les sections suivantes gardent les **offsets de notre vue décalée** (journal et firmware actuels) jusqu'à la refonte du décodeur.

## Protocole — vue décalée d'un bit (historique des captures)

Températures : entier 16 bits **big-endian ÷ 20** (pas de 0,05 °C). `01 7C` = 380 → 19,0 °C ; `01 72` → 18,5 ; `01 86` → 19,5.

Structure commune : **en-tête 3 octets** `[0..2]` | **séquence 16 bits big-endian** `[3..4]` | … | CRC en fin de trame.
**[0] = (longueur totale − 3) × 2 + sens** (bit 0 = 1 satellite → chaudière, 0 chaudière → satellite) : vérifié sur les 5 types
(`2F`→26, `23`→20, `15`→13, `62`→52, `6E`→58) → longueur déductible de [0], plus besoin de la coder en dur.
Beaucoup de champs sont **« ×2 »** (valeur décalée d'un bit, bit 0 libre) : [0], date/heure chaudière, jour de semaine.
La trame se termine juste avant `55 55 55` (préambule suivant / remplissage) ; au-delà, la fenêtre de 64 octets contient du bruit.
(Avant le 2026-11-18, on croyait l'en-tête sur 4 octets `… 96` : la séquence est passée de `96 F8` à `97 00`.)

CRC : **CRC-16, poly 0x1021, non réfléchi, xorout 0**, sur `[0..len-3]`, stocké en `[len-2..len-1]`, **init équivalente propre au type** :

| [0] | Type | Longueur (CRC inclus) | CRC | Init | Validation |
|---|---|---|---|---|---|
| `2F` | satellite complet (SAT) | 26 | [24..25] | `0x46D6` | 13 trames |
| `23` | satellite court (SATC) | 20 | [18..19] | `0x45F4` | 2 trames distinctes |
| `62` | chaudière (CHA) | 52 | [50..51] | `0x2B30` | 2 trames distinctes (55 la nuit du 18→19) |
| `15` | satellite, requête lecture (SATR) | 13 | [11..12] | `0x39AC` | 3 trames distinctes (19/11 01:05) |
| `6E` | chaudière, données lues (CHAR) | 58 | [56..57] | `0x6D92` | 3 trames distinctes (19/11 01:05) |

Init « équivalente » = absorbe un préfixe non vu. Testé sans succès : inits 0x0000 / 0xFFFF / 0x1D0F sur la synchro (avec ou sans
`54`/`55 55 54`), et un unique octet de longueur (len−4…len+3) devant la trame avec une init commune. Sans importance pour générer des trames.

Hypothèse : [1] = destinataire, [2] = émetteur (satellite `0x11`, chaudière `0x01`/`0x00`).

### Trame satellite complète `2F` (26 octets) — validée

| Offset | Valeur | Sens |
|---|---|---|
| 0..2 | `2F 00 11` | en-tête constant (type + adresses ? — hypothèse) |
| 3..4 | seq | **+8** par message, **modulo 0x200** : `96 F8` → `97 00` … `97 F8` → `96 10` (17:09, 2 messages non captés) → compteur sur [3] bit 0 + [4], bits hauts de [3] = `0x96` constants ; +1 pour la réponse chaudière. Permet de compter les messages manqués |
| 5..13 | `02 2F 40 52 00 2B 40 5E 00` | constant jusqu'ici |
| 14..15 | `08 10` | constant ; [14] = taille des données [16..23] (8) ? — hypothèse (vaut `02` dans la trame courte) |
| 16..17 | ambiance | ex. `01 7C` = 19,0 °C |
| 18..19 | consigne courante | `01 72` (18,5) → `01 7C` (19,0) ; `01 86` (19,5) en manuel « présence » (confirmé 2026-11-18) |
| 20..21 | champ A | `00 40` auto réduit (18,5), `00 42` auto confort (19,5, plage programmée), `00 46` manuel confort ; bit `0x08` en plus : `00 48` le matin (auto, avant 12:36), `00 4A` à partir de 17:09 (auto confort, chaudière en chauffe) → bits `0x02` confort, `0x04` manuel, `0x08` ? — hypothèse |
| 22..23 | champ B | = X de la dernière réponse chaudière, bit 0 parfois à 1 (la chaudière l'ignore : son écho [26..27] = B & `FFFE`) ; `00 00` / `00 01` **seulement dans la trame qui annonce un changement de consigne**, la trame suivante reprend X |
| 24..25 | CRC | voir ci-dessus |

### Trame satellite courte `23` (20 octets)

`23 00 11 | seq(2) | 02 2F 40 52 00 2B 40 5E 00 | 02 04 | ambiance(2) | CRC(2)`. Ambiance seule (`01 7D`, `01 7C`).
Vue suivie immédiatement d'une réponse chaudière (seq+1) ; à 13:20:11 suivie 5 s après d'une trame complète hors cadence.
Rôle exact inconnu (interrogation de la chaudière ? — hypothèse).

```
2F 00 11 96 B8 02 2F 40 52 00 2B 40 5E 00 08 10 01 7C 01 72 00 48 01 8D 3B 1E
2F 00 11 96 C8 02 2F 40 52 00 2B 40 5E 00 08 10 01 7C 01 72 00 48 01 8D 3B 86
2F 00 11 96 D0 02 2F 40 52 00 2B 40 5E 00 08 10 01 7C 01 7C 00 48 00 00 51 D0
2F 00 11 96 D8 02 2F 40 52 00 2B 40 5E 00 08 10 01 7C 01 7C 00 48 01 8C 8F 5C
2F 00 11 96 E0 02 2F 40 52 00 2B 40 5E 00 08 10 01 7C 01 7C 00 48 01 8C 8F 10
```

### Trame chaudière `62` (réponse, 52 octets) — partielle

| Offset | Valeur | Sens |
|---|---|---|
| 0..2 | `62 11 01` | en-tête |
| 3..4 | seq satellite + 1 | `96 B9`, `96 F1`, `97 41` |
| 5..11 | `02 2E 54 0A 14 00 00` | constant |
| **12..17** | **date/heure de la chaudière, BCD × 2** | `4C 22 30 42 20 24` → `26 11 18 21 10 12` = **2026-11-18 21:10:12** ; passage à minuit `30 46` → `32 00` ; ~26 s d'avance sur le NTP (constant). Ex-« compteur [15..16] » = heure:minute. **Confirmé** sur 60 réponses |
| 18 | `00` / `10` (`08` × 2) | `10` tant que X est au-dessus du plancher (20:29 → 21:59, 13:39 → 14:59), `00` quand X = plancher `018C` (22:09 →) ou bas (16:39 X 21,5) → **demande de chauffe** (pas la flamme : le brûleur cycle à 3–4 min sous `10`) — hypothèse forte |
| 19 | `06` → `08` à minuit | **jour de la semaine × 2** (3 = mercredi 18, 4 = jeudi 19) — confirmé |
| 20..21 | ambiance (écho) | |
| 22..23 | consigne (écho) | |
| 24..25 | champ A (écho) | `00 48` → `00 46` |
| 26..27 | B reçu & `FFFE` | écho du B satellite (21:59 : `0000` après un changement) |
| 28..29 | X (toujours pair) | nouvelle consigne d'eau ? ; pas proportionnel à l'écart (−4…−`C` pour ±0,1 °C, `0x10`–`0x18` pour ±0,5 °C) ; plancher `018C` (19,8 °C) ; le satellite la renvoie en B au message suivant |
| 30..49 | `09 EC 00…00 09 EC 00…00 0x` | `09EC` = 2540 → **127,0 °C** (÷20) = valeur « sonde absente » ? (sonde extérieure / 2ᵉ zone) — hypothèse ; [49] `00`/`01` sans motif clair |
| 50..51 | CRC | init `0x2B30` |

```
62 11 01 96 F1 02 2E 54 0A 14 00 00 4C 22 30 24 6E 0A 00 06 01 7C 01 7C 00 48 01 8C 01 8C 09 EC 00 00 00 00 00 00 00 00 09 EC 00 00 00 00 00 00 00 01 E4 72
62 11 01 97 41 02 2E 54 0A 14 00 00 4C 22 30 26 60 24 00 06 01 7C 01 86 00 46 01 D0 01 E2 09 EC 00 00 00 00 00 00 00 00 09 EC 00 00 00 00 00 00 00 00 08 74
```

### Capture du 2026-11-18 : passage en manuel « présence » (consigne 19,5, ambiance 19,0)

La consigne `01 86` est bien émise (12:40:27) et **écho par la chaudière** (13:29:46) → liaison radio OK. Pas d'allumage
constaté au début ; **la chaudière s'est bien mise en route ensuite, heure inconnue** (avant le retour en auto de 14:07, a priori). Champ B du satellite : `018D` 19,85 (12:59) → `0194` 20,20 (13:09) → `01A6` 21,10 (13:19) → `01D0` 23,20 (13:20)
→ `01D1` 23,25 (13:29) → `01E3` 24,15 (13:39) → `01F4` 25,00 (13:49) → `0207` 25,95 (13:59) : rampe régulière **≈ +0,9 °C / 10 min**
(+17 à +19 unités) une fois lancée.
Retour en auto à 14:07:02 (consigne 18,5) : trame immédiate, A `0040`, **B `0001`**. B vaut `0000`/`0001` dans la trame qui annonce
un changement de consigne (12:36:59, 12:40:27, 14:07:02, 15:59:45), mais la trame suivante reprend la trajectoire (14:09 : `022C`) :
ce n'est **pas** une remise à zéro, plutôt un marqueur « consigne modifiée ».
Hypothèse : B/X = température d'eau (départ) visée, qui monte par paliers tant que l'ambiance reste sous la consigne ; la chaudière
n'allume que quand elle dépasse un seuil (température d'eau actuelle ou minimum brûleur). La chaudière semble calculer le palier suivant
(X = précédent + `0x12`) et le satellite le reprend en B. Allumage confirmé sans heure : seul changement d'état chaudière capté
= 13:39:46 ([16] `60`→`80`, [18] `00`→`10`, B ≈ 24,15 °C). [16] = minutes de l'horloge chaudière (voir la nuit du 18→19) ;
[18] = demande de chauffe (hypothèse forte).
Réception irrégulière : trame satellite de 12:49:45 et plusieurs réponses chaudière manquantes. Firmware corrigé chargé à 13:50:42 : décodage SAT OK.

### Suite du 2026-11-18 (14:07 → 16:53) : auto réduit puis plage confort

| Heure | Sat. amb / cons | A | B (°C) | Chaudière [15..16] / [18] | X (°C) |
|---|---|---|---|---|---|
| 14:07:02 | 19,00 / 18,50 | 40 | `0001` (changement) | | |
| 14:09:45 | 19,00 / 18,50 | 40 | 27,80 | | |
| 14:19:45 | 19,00 / 18,50 | 40 | 27,90 | | |
| 14:29:45 | 19,00 / 18,50 | 40 | 27,10 | `2860` / `10` | 25,90 |
| 14:39:45 | | 40 | 25,95 | | |
| 14:49:46 | | 40 | 24,90 | `28A0` / `10` | 23,90 |
| 14:59:46 | 19,10 / 18,50 | 40 | 23,95 | `2A00` / `10` | 23,00 |
| 15:09 → 15:49 | 19,10 / 18,50 | 40 | 23,05 → 21,45 → 19,90 → 19,80 → 19,85 (plancher) | | |
| **15:59:45** | 19,10 / **19,50** | **42** | `0001` (changement programmé) | | |
| 16:09 / 16:19 | | 42 | 19,85 / 19,85 | | |
| 16:29:46 | | 42 | 20,05 | | |
| 16:39:46 | | 42 | 20,75 | `2C80` / `00` | 21,50 |
| 16:49:46 | | 42 | 21,55 | | |
| 16:53:11 | SATC amb 19,15 (hors cadence) | | | | |
| 16:53:23 | 19,10 / 19,50 (hors cadence) | 42 | 23,10 (saut +1,55) | | |

- **Régulation** : X/B se comporte comme une consigne d'eau calculée par la chaudière (PI ?) : monte ≈ +0,8 à +0,9 °C / 10 min
  quand ambiance < consigne, descend ≈ −0,9 à −1,2 °C / 10 min quand ambiance > consigne, plancher ≈ 19,8 °C (`018C`/`018D`,
  valeur déjà vue à l'équilibre ambiance = consigne le matin). Inertie : B monte encore 2 messages après le passage à 18,5. — hypothèse
- **Basculement programmé** vu à **15:59:45** (créneau normal des 10 min) : plage confort programmée à **16:00** (confirmé par
  l'utilisateur) → le changement de plage est envoyé au créneau suivant, pas forcément par un message immédiat.
- 16:53 : SATC + SAT hors cadence avec saut de B (+`0x1F`), comme à 13:20 (+`0x2A`). Déclencheur inconnu : l'**affichage de la
  température sur le satellite ne déclenche rien** (note 17:11:49, seq `9610` → `9618` sans message intermédiaire).

### Première chauffe observée avec horodatage (2026-11-18, auto confort 19,5, ambiance 19,0)

| Heure | Événement (notes / trames) |
|---|---|
| 16:53:23 | SAT B 23,10 |
| 17:09:45 | SAT B 23,80, **A `4A`** (bit `0x08` apparu), seq `9610` (2 messages manqués depuis 16:53) |
| ~17:13 | chauffage actif, circulateur en route, eau 27 ; brûleur allumé à 17:13:56 (eau 26) |
| 17:17:16 | brûleur éteint (eau 26–27) |
| 17:19:45 | SAT B 24,60 |
| 17:27 | brûleur allumé (eau 27) |
| 17:29:45 | SAT B 25,95 |
| 17:31:23 | brûleur éteint (eau 28) |

- Cycles brûleur courts (3–4 min) avec une eau à 26–28 °C, soit 2 à 3 °C au-dessus de B → puissance mini du brûleur supérieure au
  besoin (court-cyclage) ; la chauffe démarre quand B/X dépasse ≈ 23,5–24 °C (cohérent avec 13:39, X 24,1 → 25,0, [18] `10`). — hypothèse
- **Aucune réponse chaudière captée de 16:49 à 17:29** : [18] et le compteur [15..16] ne peuvent pas encore être corrélés au brûleur.
  La réception de la chaudière est le point bloquant (antenne 868 MHz sur le U.FL ? position du sniffer ?).
- **Doublons = artefact du firmware, pas des réémissions** : les deux copies sont identiques **y compris le bruit après `55 55 55`**
  (impossible pour deux réceptions), avec un RSSI parfois très différent (17:19:45 : −65 / −98). Ils n'apparaissent jamais sur un
  créneau où la réponse chaudière est captée. Cause probable : la réponse chaudière arrive pendant le traitement (journal LittleFS,
  série, OLED) de la trame satellite ; le `startReceive()` qui suit réinitialise le tampon et le `readData()` suivant relit l'ancienne
  trame → réponse chaudière perdue. Sniffer rapproché de la chaudière (17:41) : 0 réponse captée sur 16 créneaux, satellite −112 dBm.
- BOOT 14:18:21 = téléversement du firmware « page 3 ».

### Nuit du 18 au 19/11 (firmware à réception asynchrone)

- **55 créneaux de 20:29 à 05:29 : 55 trames satellite + 55 réponses chaudière, 0 doublon**, 2 CRC chaudière KO (fin de trame
  `2A AA AA` = glissement d'un bit) → le diagnostic « réponse perdue pendant le traitement » est confirmé ; la radio était bonne.
- 20:29 → 21:49 : confort 19,5, ambiance 19,4 → 19,6 ; X oscille 27,8 → 28,2 → 26,7 (petits pas), [18] = `10`.
- **21:59:45 : passage programmé en réduit** (18,5, A `40`, B `0000`) ; réponse chaudière X = 28,7 puis **22:09 : X tombe d'un coup
  au plancher 19,8** et [18] → `00` (à 14:07, après le manuel, X était au contraire redescendu en rampe — différence inexpliquée).
- Nuit : X = B = `018C` (B alterne `018C`/`018D`), ambiance 19,6 → 19,2, [18] = `00`.
- **A : bit `0x08` effacé à chaque changement de consigne** (12:36:59, 15:59:45, 21:59:45) **puis remis plus tard** (17:09 = +70 min,
  00:59:45 = +3 h) → sens inconnu (« consigne stable » ? « apprentissage » ?) — hypothèse.
- **01:05:09–01:05:11 : 3 échanges d'un nouveau type** hors cadence (seq `9790`/`9798`/`97A0`, +1 pour la chaudière) :
  - satellite `15 00 11 seq 02 06 F2 xx 00 3n CRC` avec xx = `34`, `64`, `94` (pas de `0x30`) → **requête de lecture mémoire** de
    48 octets aux adresses `F234`, `F264`, `F294` ? ([10] `30` puis `31`) — hypothèse ;
  - chaudière `6E 11 01 seq 02 06 60 <48 octets> CRC` : le 1er bloc contient **`YY YY YY Y9 96 01 96 11`** (le mot de synchro de
    l'installation à 1 bit près, puis `96`, `01`, `11` = octet haut de séquence et adresses) → configuration radio / appairage ;
    les blocs 2 et 3 contiennent des motifs répétés `96 1E 28 A0`, `00 02 96 1E 28 A0` (programmes horaires ?).
  - Rythme probable : synchronisation quotidienne nocturne (à confirmer la nuit prochaine).

### Rythme et autres trames

- Échange satellite → chaudière **toutes les 10 min**, plus un message immédiat à chaque modification de consigne sur le satellite.
- Trames non identifiées, ex. `55 55 55 FF FF FF FF 79 FF 3F …` (autre équipement 868 MHz, Verisure probablement).

## Contexte de l'installation lors des captures

Consigne basse (jour) 18,5 °C, passée à 19,0 ; consigne haute 19,5 ; ambiance 19,0 ; chaudière à l'arrêt.

## Firmware `frisquet_sniffer.ino` (état actuel)

- Réception seule, synchro `YY YY YY YY`, 64 octets fixes. **Réception asynchrone** (2026-11-18 soir) : interruption DIO1 →
  notification d'une tâche FreeRTOS prioritaire (cœur 1) qui fait `readData` + `getRSSI` + `startReceive` immédiat et dépose la trame
  dans une file (8) ; `loop()` décode / journalise / affiche. File pleine → ligne `NOTE file radio pleine, perdues=N`.
  Seule la tâche radio touche au SX1262 après `setup()` (`startReceive()` réinitialise le tampon RX de RadioLib).
- Décodage SAT / SATC / CHA sur l'en-tête 3 octets, séquence 16 bits, CRC logiciel des 3 types (état mis à jour seulement si CRC ok),
  compteurs total / satellite / chaudière / autres / CRC ok / KO.
- OLED 3 pages (bouton PRG) : p.1 compteurs, ambiance, consigne, heures dernières trames, état chaudière ;
  p.2 IP, séquences 16 bits, champs A/B (hexa et °C), CRC ;
  p.3 chaudière : heure dernière trame, octets [16] / [18], X [28..29] et précédent [26..27] en °C,
  2 derniers changements de [16]/[18] horodatés (`hh:mm:ss 60/00>80/10`) → corréler avec l'état du brûleur sans surveiller en continu.
- Ligne de journal chaudière : `CHA seq=… etat=[16]/[18] amb cons A B X CRC`.
- Wi-Fi (identifiants dans `secrets.h`), NTP Europe/Paris, mDNS `frisquet-sniffer.local`.
- Journal LittleFS `/frisquet.log` (plafond ~1,2 Mo, plus d'écriture au-delà). Web : `/` (état + formulaire de note), `/log`, `/note?t=…`, `/clear`.
- Format de ligne : `AAAA-MM-JJ hh:mm:ss RSSI=-98 <décodage> | <64 octets hexa>` ; `… NOTE <texte>` ; `… BOOT`.
  Sans NTP l'horodatage est `t+<s>s`.

## Hypothèses ouvertes

0. Résolu par OpenFrisquetVisio (2026-11-19) : cadrage, CRC, adresses, types, état chaudière, mode, trames `15`/`6E` (voir « cadrage réel »).
   Restent ouverts : sens exact de X / B (mot « options »), rôle de la lecture nocturne `0x791A`–`0x795F`.
1. La chaudière ne connaît ni les plages horaires ni les deux consignes : le satellite n'envoie que la **consigne courante**.
2. Chaudière [18] = `10` (`08`×2) demande de chauffe ; [12..17] date/heure et [19] jour de semaine sont **confirmés**.
   Conséquence : c'est la chaudière qui donne l'heure (le satellite se recale probablement dessus).
3. Champ A satellite = mode (`40` auto réduit, `42` auto confort, `46` manuel confort ; bit `0x08` effacé au changement de consigne puis remis) ; X chaudière [28..29] = consigne d'eau
   régulée par la chaudière (±0,9 °C / 10 min selon le signe de consigne − ambiance, plancher ≈ 19,8 °C), reprise en B par le satellite ;
   B = `0000`/`0001` = marqueur de changement de consigne.
4. [1] = destinataire, [2] = émetteur ; [14] = taille des données.
5. Rôle de la trame courte `23` et de l'init CRC propre à chaque type.
6. Trames `15` / `6E` = lecture de la mémoire de la chaudière par blocs de 48 octets (config radio, programmes ?).

## Tests prévus (noter chaque action via `/note`)

- Manuel avec un **écart franc** (ex. consigne 22 °C) : B doit monter plus vite et la chaudière démarrer → identifier l'octet chaudière qui change à l'allumage.
- Vérifier sur la chaudière le **mode été/hiver**.
- Modifier la **consigne haute inactive** : rien ne doit changer dans les trames (valide l'hypothèse 1).
- Basculement de plage programmé : vu le 2026-11-18 à 15:59:45 (plage de 16:00, cons 19,5, A `42`).
- Afficher la température sur le satellite : fait le 2026-11-18 à 17:11:49 → aucune émission.
- Réception des réponses chaudière : résolue par la réception asynchrone (55/55 la nuit du 18→19).
- Noter via `/note` le début / la fin de chauffe (circulateur) pour confirmer [18] ; vérifier si les trames `15`/`6E` reviennent vers 01:05.
  Ne pas confondre avec un puisage d'eau chaude sanitaire.


## Sniffer : environnement Arduino (archivé)

- Sketch : `frisquet_sniffer/frisquet_sniffer.ino` (+ `secrets.h`, `sketch.yaml`).
- Cœur `esp32:esp32` 3.3.12 (Espressif), FQBN **`esp32:esp32:heltec_wifi_lora_32_V3`**.
- **RadioLib 8.0.0** — API récente : `ConfigFSK_t` (unités entières Hz, bit/s ; `RADIOLIB_UNIT_KILO()`), `radio.beginFSK(cfg)`,
  `radio.tcxoVoltage = RadioLibTCXOVoltage_t::Voltage1V8`, `setDio1Action()` (`setPacketReceivedAction()` n'existe plus sur SX1262).
- **ThingPulse « ESP8266 and ESP32 OLED driver for SSD1306 displays »** 4.6.2 (`SSD1306Wire.h`).
- Bibliothèques installées dans `~/Documents/Arduino/libraries` (partagées avec l'IDE Arduino).

```bash
# Installation (une fois)
brew install arduino-cli
arduino-cli core update-index && arduino-cli core install esp32:esp32
arduino-cli lib install RadioLib "ESP8266 and ESP32 OLED driver for SSD1306 displays"
cp frisquet_sniffer/secrets.example.h frisquet_sniffer/secrets.h   # puis renseigner SSID / mot de passe

# Compilation / téléversement / moniteur (FQBN et port par défaut dans frisquet_sniffer/sketch.yaml)
arduino-cli compile --output-dir build frisquet_sniffer
arduino-cli compile -u frisquet_sniffer          # compile + téléverse
arduino-cli monitor -p /dev/cu.usbserial-0001 -c baudrate=115200
arduino-cli board list                           # si le port change : mettre à jour sketch.yaml

# Journal et analyse
mkdir -p logs && curl -s http://frisquet-sniffer.local/log -o logs/$(date +%Y%m%d-%H%M).log
curl -s "http://frisquet-sniffer.local/note?t=consigne%20haute%20%2B0.5"   # note horodatée dans le journal
python3 tools/analyse_log.py logs/xxx.log                      # ou '-' (stdin) ou l'URL /log directement
python3 tools/analyse_log.py http://frisquet-sniffer.local/log --type cha --hexa
```

Options de `analyse_log.py` : `--type sat|cha|aut`, `--hexa` (octets bruts), `--brut` (ne pas masquer seq/CRC dans les Δ),
`--long CHA=40` (longueur à comparer quand le CRC est inconnu ; sinon 64 → la fin de fenêtre, du bruit, apparaît dans les Δ).
Le script cherche aussi automatiquement l'emplacement du CRC d'un type inconnu (« autres ») : plus petite position où la même init
CRC-16/0x1021 explique ≥ 2 trames distinctes (les positions suivantes collent aussi à cause du `55 55 55` constant qui suit la trame).
`logs/` et `*.log` sont ignorés par git.
