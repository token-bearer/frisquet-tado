# 4. Données

| Id | Exigence | Phase | Statut |
|---|---|---|---|
| DON-01 | **Historique** stocké sur le Pi en SQLite : par pièce (température, consigne, humidité) et pour la passerelle (ambiance calculée, ambiance vue par la chaudière, consigne, chauffe, extérieur), **1 point par minute**. | P1 | Acquis |
| DON-02 | Rétention : **détail 1 min pendant 30 jours**, puis **moyenne horaire (avec min / max) conservée 2 ans** (≈ quelques dizaines de Mo). Agrégation et purge chaque nuit. | P1 | Acquis (Q9) |
| DON-03 | **Journal des événements** : démarrage, changement de mode / réglage / exclusion de pièce (avec origine écran / réseau), codes faux, boost, garde-fou on/off, perte / retour d'un lien, valeurs aberrantes. Rétention 1 an. | P1 | Acquis |
| DON-04 | **Réglages** et mode courant persistés (fichier JSON à côté de la base), relus au démarrage. Les variables d'environnement ne gardent que l'infrastructure (port, MQTT, chemin Matter, `OFV_ECRITURE`). | P1 | Acquis |
| DON-05 | Export CSV de l'historique depuis la page Historique. | P3 | Plus tard |
| DON-06 | Écritures limitées (lot par minute) pour ménager le support. | P1 | Acquis |
| DON-08 | **Support de stockage** : système et données (base, journal, réglages) sur le **SSD NVMe** du HAT M.2, sur lequel le Pi démarre ; la microSD reste vide dans le Pi, en secours (on y écrit un système de dépannage depuis le Mac en mode RPIBOOT si le SSD lâche). Pas de choix du support dans l'interface. *Simplifié le 2026-12-04 : le Pi est installé directement sur le NVMe.* | P1 | Acquis |
| ~~DON-09~~ | ~~Changement de support avec migration~~ → **abandonné** (2026-12-04) : un seul support, le NVMe (DON-08). | — | Abandonné |
| ~~DON-10~~ | ~~Déroulé de la migration microSD → SSD, formatage d'un SSD vierge~~ → **abandonné** (2026-12-04), avec DON-09. | — | Abandonné |
| DON-07 | Publication de l'état de la passerelle sur MQTT (`passerelle/…`) pour une domotique future (Home Assistant). | P3 | Plus tard |
