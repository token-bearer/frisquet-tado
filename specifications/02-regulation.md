# 2. Régulation

## 2.1 Pièce virtuelle

La chaudière voit une seule pièce : la **pièce pilote** (la plus en déficit), avec sa consigne tado et une ambiance
déduite de son déficit borné.

| Id | Exigence | Phase | Statut |
|---|---|---|---|
| REG-01 | Source des pièces = tado X par abonnement Matter (`localTemperature` 0,01 °C, `occupiedHeatingSetpoint`, humidité). Les têtes thermostatiques ne sont pas une source. | P1 | Acquis |
| REG-02 | Déficit d'une pièce = consigne tado − température. **Pièce pilote = la pièce au plus grand déficit** parmi les pièces non exclues. Pas de pondération. | P1 | Acquis (Q3) |
| REG-02b | **Exclusion** : chaque pièce peut être exclue du calcul depuis la page Réglages (ex. Couloir, fenêtre ouverte). Une pièce exclue reste affichée (tuile grisée, mention « exclue ») et historisée. Toutes exclues = garde-fou GF-01. | P1 | Acquis (Q3) |
| REG-03 | Ambiance envoyée = consigne envoyée − déficit de la pièce pilote, déficit borné à [−3 ; +5] °C, arrondi au 0,1 °C (résolution du protocole). Hors bornes, c'est donc la température réelle de la pièce pilote. | P1 | Acquis |
| REG-04 | Consigne envoyée = **consigne tado de la pièce pilote** : elle suit le programme tado (ex. réduit la nuit) et change quand la pièce pilote change. Sans pièce pilote (garde-fou) : **consigne de repli** réglable, 20 °C par défaut. | P1 | Acquis (Q2) |
| REG-05 | Une pièce sans remontée depuis 30 min (réglable) est ignorée. | P1 | Acquis |
| REG-06 | Recalcul à chaque remontée tado ; OFV relaie à la chaudière à son rythme (cycle de 10 min calé sur l'heure chaudière, plus envoi immédiat sur changement). | P2 | Acquis |
| REG-07 | Mode transmis à la chaudière dans la trame satellite : **confort permanent** (`05`), pour que seule la consigne envoyée compte et que la chaudière n'applique pas son propre passage en réduit (le réduit vient déjà de la consigne tado). **Hypothèse** à vérifier en P2. | P2 | Acquis (hypothèse) |
| REG-08 | Pas de régulation propre (PID, hystérésis) côté passerelle : la chaudière régule déjà sa température d'eau (≈ ±0,9 °C / 10 min selon le signe de consigne − ambiance, **hypothèse** tirée des captures du 18/11). | P1 | Acquis |

Remarque : si la chaudière ne réagit qu'au **signe** de consigne − ambiance (hypothèse ci-dessus), les bornes de REG-03
ont peu d'effet ; à mesurer en P2 avant de les affiner.

## 2.2 Modes et boost

Le programme et les consignes restent dans tado (OBJ-02, Q1) : les modes de la passerelle ne font que contourner
temporairement le calcul de 2.1, sans rien écrire dans tado. Modes retenus (Q4) : **Auto, Hors gel, Arrêt, Boost**.

| Id | Exigence | Phase | Statut |
|---|---|---|---|
| MOD-01 | **Auto** (défaut) : suivre les tado (2.1). | P1 | Acquis |
| MOD-02 | **Hors gel** : la chaudière ne chauffe que pour maintenir la **température hors gel** dans la pièce la plus froide, quelles que soient les consignes tado. Température réglable dans la page Réglages, **7 °C par défaut**. Usage : absence longue. Mise en œuvre proposée : consigne envoyée = température hors gel, ambiance = température de la pièce la plus froide. | P2 | Acquis (Q4) |
| MOD-03 | **Arrêt** (été) : chaudière jamais sollicitée pour le chauffage (ECS non concernée). Mise en œuvre à préciser en P2 (ambiance au-dessus de la consigne, ou mode hors gel de la chaudière). | P2 | Acquis (Q4) |
| MOD-04 | **Boost** : forcer la chauffe pendant 30 min (durée réglable dans la page Réglages) en envoyant le déficit maximal, puis retour automatique au mode précédent. | P2 | Acquis (Q4) |
| MOD-05 | Confort / Réduit : **supprimés** de l'interface (doublon du programme tado). | — | Acquis (Q1) |
| MOD-06 | Aucune écriture vers les tado (Matter en lecture seule). | P1 | Acquis (Q1) |
| MOD-07 | Après une coupure ou un redémarrage, le **dernier mode reprend**, sauf le boost : Auto → Auto, Hors gel → Hors gel, Arrêt → Arrêt, **Boost → Auto**. | P1 | Acquis |

## 2.3 Garde-fous

| Id | Situation | Comportement | Phase | Statut |
|---|---|---|---|---|
| GF-01 | Plus aucune pièce fraîche (Matter, Apple TV ou Thread en panne) | consigne = consigne de repli, ambiance = consigne : la chaudière se maintient au repos régulé, pas de chauffe à l'aveugle ; alerte à l'écran et au journal ; retour au calcul normal dès qu'une pièce remonte | P1 | Acquis (Q5) |
| GF-02 | Une seule pièce muette | ignorée, signalée sur sa tuile | P1 | Acquis |
| GF-03 | Valeur aberrante (température hors [0 ; 40] °C, saut > 5 °C en 1 min) | valeur ignorée, signalée au journal | P1 | Acquis |
| GF-04 | Lien MQTT app ↔ OFV perdu | l'app le signale. **Côté OFV (correctif local)** : sans message `…/set` depuis 30 min, OFV envoie de lui-même ambiance = consigne (dernière consigne reçue), l'affiche sur l'OLED et le publie en MQTT dès que le lien revient ; reprise normale au premier message reçu. | P2 | Acquis (Q6) |
| GF-05 | Pi ou app arrêté | même repli OFV que GF-04 | P2 | Acquis (Q6) |
| GF-06 | Heltec / OFV arrêté | la chaudière ne reçoit plus rien : comportement chaudière sans satellite **inconnu** (à observer une fois en P2) ; secours = remettre les piles du satellite d'origine | P2 | Acquis |
| GF-07 | Écriture vers OFV (`…/set`) | n'a lieu que si `OFV_ECRITURE=1` **et** OFV en satellite virtuel ; sinon l'app reste en écoute seule et l'affiche | P1 | Acquis |

## 2.4 Liaison chaudière (OFV)

| Id | Exigence | Phase | Statut |
|---|---|---|---|
| OFV-01 | Lecture de l'état chaudière par MQTT (`frisquet/z1/*`, `frisquet/chaudiere/*`, sujets à confirmer sur un vrai broker). | P1 | Acquis |
| OFV-02 | Affichage de l'heure du dernier échange radio et de l'écart entre l'ambiance vue par la chaudière et l'ambiance calculée. Présentation à affiner avec les maquettes. | P1 | Acquis |
| OFV-03 | Envoi de l'ambiance (`frisquet/z1/temperatureAmbiante/set`), de la consigne et du mode. | P2 | Acquis (sur demande explicite) |
| OFV-04 | Firmware OFV : correctif local minimal ; toute modification de la logique radio est justifiée et décrite dans docs/ofv.md. | — | Acquis |
| OFV-05 | L'app republie ambiance, consigne et mode **toutes les 5 min** même sans changement, pour alimenter le délai de repli d'OFV (GF-04). | P2 | Acquis (Q6) |
| OFV-06 | Correctif OFV du repli (GF-04) : délai réglable dans le portail OFV (30 min par défaut), ajouté à `ofv/ofv-local.patch`, sans autre changement de la logique radio. | P2 | Acquis (Q6) |

## 2.5 Température extérieure (Open-Meteo)

| Id | Exigence | Phase | Statut |
|---|---|---|---|
| EXT-01 | Lecture Open-Meteo toutes les 15 min, coordonnées réglables arrondies à 2 décimales : température et **temps actuels** (`current=temperature_2m,weather_code`) et **prévision** (prochaines heures et lendemain : `hourly`, `daily` min / max + `weather_code`). Affichage sur l'accueil avec pictos ; température historisée. | P1 | Acquis |
| EXT-02 | Pas de réponse depuis plus d'1 h : valeur affichée périmée (IHM-04) ; aucun effet sur la régulation en P1 / P2. | P1 | Acquis |
| EXT-03 | Envoi à la chaudière comme **sonde extérieure émulée** (`frisquet/sondeExterieure/temperatureExterieure/set`), passage en loi d'eau : **émission 868 MHz** et association sur la chaudière, sur demande explicite ; repli à 5 °C si plus de réponse depuis 1 h. | P3 | Acquis |

## 2.6 Frisquet Connect émulé

OFV peut émuler le module **Frisquet Connect** et lire les mesures internes de la chaudière, absentes du dialogue satellite.
Voir [docs/ofv.md](../docs/ofv.md) (`Connect.cpp`, lectures `0x79E0` / `0x79F2` / `0x7A18`…).

| Id | Exigence | Phase | Statut |
|---|---|---|---|
| CON-01 | Activation de l'émulation Connect dans OFV : **émission 868 MHz** et association sur la chaudière (« Partenaire › Ajouter › Connect », id `0x7E`), sur demande explicite, antenne branchée. *Fait le 2026-12-04, avancé de P2.* | P1 | Acquis |
| CON-02 | Données lues et publiées en MQTT par OFV : consommation de gaz **de la veille** et de l'année (kWh, chauffage et ECS), température **eau chaude** (ECS), **départ** zone 1 et sa consigne, **corps de chauffe**, **pression**, fumées, puissances, mode ECS, état chaudière. Sujets relevés dans [docs/ofv.md](../docs/ofv.md). | P1 | Acquis |
| CON-03 | Accueil : tuiles **Gaz hier** (kWh, chauffage + ECS ; pas de m³, la conversion n'est pas connue), **Eau chaude**, **Départ** (zone 1), **Pression** dans le groupe Chaudière ; les autres mesures en page Diagnostic (carte Frisquet Connect). Départ et pression historisés (DON-01). Gaz en Historique (PG-02) : **par jour** d'après la veille publiée en MQTT (gardée par l'app à partir du 2026-12-04), **par mois** lus toutes les heures dans le portail d'OFV (`/api/dashboard`, année en cours et précédente ; `OFV_PORTAIL_URL` et `OFV_PORTAIL_MDP` dans `app/.env`), table `gaz` gardée sans limite. | P1 | Acquis |
| CON-04 | Connect inactif (P1) ou muet : tuiles affichées « — » grisées avec la mention « Connect inactif » ou l'âge de la dernière valeur (IHM-04). | P1 | Acquis |
