# 3. Interface

Une seule application web, servie par le processus de l'app : **kiosk** Chromium sur le Touch Display 2 (720 × 1280
portrait) et **navigateurs du réseau local** (téléphone, Mac) sur `http://frisquet.local:8080`. Mise à jour en direct
(WebSocket). Référence visuelle : [docs/maquettes/accueil.html](../docs/maquettes/accueil.html).

## 3.1 Généralités

| Id | Exigence | Phase | Statut |
|---|---|---|---|
| IHM-01 | Français, °C au dixième, heure locale 24 h. | P1 | Acquis |
| IHM-02 | Même page sur l'écran et sur le réseau, adaptée en largeur (téléphone portrait, Mac). | P1 | Acquis |
| IHM-03 | Utilisable au doigt sur l'écran 5" : cibles ≥ 48 px, pas de survol nécessaire. | P1 | Acquis |
| IHM-04 | Valeur périmée (lien perdu, pièce muette) affichée grisée avec son âge, jamais comme si elle était fraîche. | P1 | Acquis |
| IHM-05 | Bandeau permanent si l'app est en **écoute seule** (P1) ou en **garde-fou**. | P1 | Acquis |
| IHM-06 | Écran du coffret : **s'éteint après 5 min sans toucher** (délai réglable dans la page Réglages), à toute heure ; **un tap le rallume**. Ce tap de réveil ne déclenche aucune action. | P1 | Acquis (Q8) |
| IHM-06b | Sur alerte (garde-fou, lien perdu), l'écran se rallume seul et son **rétroéclairage pulse lentement** pour attirer l'attention, jusqu'à un tap ou la fin de l'alerte ; puis veille normale. | P1 | Acquis |
| IHM-07 | Accès réseau : **lecture libre**, **actions protégées par un code** (changement de mode, boost, réglages, exclusion de pièce). L'écran du coffret (connexion depuis `localhost`) n'a pas besoin du code. Jamais exposé sur Internet. | P1 | Acquis (Q7) |
| IHM-08 | Code : 4 à 6 chiffres, modifiable dans la page Réglages depuis l'écran du coffret, stocké haché. Saisi une fois par appareil, mémorisé 90 jours (cookie de session). | P1 | Acquis |
| IHM-09 | Après 5 codes faux, attente d'une minute avant le prochain essai ; tentatives notées au journal. | P1 | Acquis |

## 3.2 Pages

| Id | Page | Contenu | Phase | Statut |
|---|---|---|---|---|
| PG-01 | **Accueil** | état des liens (PoE, radio, tado n/5), ambiance envoyée + consigne, chaudière (chauffe / repos, eau visée), extérieur, mode, explication du calcul (« Chambre 1, la plus en retard : 18,3 pour 20,0 »), tuiles pièces (température, consigne, humidité, déficit, âge), courbe 24 h de la pièce touchée, boutons de mode, dernier échange radio, état du garde-fou | P1 | Acquis (maquette) |
| PG-02 | **Historique** | courbes par pièce et chaudière sur 24 h / 7 j / 30 j (détail minute), puis mois / saison / année (horaire), jusqu'à 2 ans | P1 | Acquis |
| PG-03 | **Réglages**, par rubriques (détail en 3.3) : Régulation, Écran, Extérieur (Open-Meteo), Réseau, Pièces Matter, Code, Sauvegarde, Stockage | P1 | Acquis |
| PG-04 | **Diagnostic** | état Matter (nœuds, dernière remontée), MQTT, OFV (sujets reçus, dernier échange), version de l'app, journal des événements | P1 | Acquis |

## 3.3 Réglages

Modifiables depuis l'écran **et** le réseau (avec le code, IHM-07), appliqués sans redémarrage.

| Id | Rubrique | Contenu | Phase | Statut |
|---|---|---|---|---|
| CFG-01 | Régulation | consigne de repli (20 °C), température hors gel (7 °C), durée du boost (30 min), bornes du déficit, délai pièce muette (30 min) | P1 | Acquis |
| CFG-02 | Écran | délai de mise en veille (5 min) | P1 | Acquis |
| CFG-03 | Extérieur | coordonnées pour Open-Meteo (arrondies à 2 décimales), activation (EXT-01) | P1 | Acquis |
| CFG-04 | Réseau | adresse du Pi : DHCP ou IP fixe (adresse, masque, passerelle, DNS), nom d'hôte, serveur NTP ; affichage de l'IP et de la MAC | P1 | Acquis |
| CFG-05 | Pièces Matter | **appairer un tado** (code d'appairage multi-admin obtenu dans Maison > thermostat > Réglages > « Activer le mode d'appairage »), lister les nœuds, nommer la pièce, exclure du calcul (REG-02b), **retirer** un nœud | P1 | Acquis |
| CFG-06 | Code | changer le code d'accès (IHM-08) | P1 | Acquis |
| CFG-07 | Sauvegarde | exporter / importer (EXP-06) | P1 | Acquis |
| CFG-09 | Stockage | support des données : microSD ou SSD NVMe détecté (DON-08) ; place libre ; migration avec barre de progression (DON-09) | P1 | Acquis |
| CFG-08 | Sûreté des réglages sensibles : un changement **réseau** est annulé automatiquement s'il n'est pas confirmé depuis la nouvelle adresse sous 2 min ; retirer un tado demande une confirmation explicite. | — | P1 | Acquis |
