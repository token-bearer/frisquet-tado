# 4. Données

| Id | Exigence | Phase | Statut |
|---|---|---|---|
| DON-01 | **Historique** stocké sur le Pi en SQLite : par pièce (température, consigne, humidité) et pour la passerelle (ambiance calculée, ambiance vue par la chaudière, consigne, chauffe, extérieur), **1 point par minute**. | P1 | Acquis |
| DON-02 | Rétention : **détail 1 min pendant 30 jours**, puis **moyenne horaire (avec min / max) conservée 2 ans** (≈ quelques dizaines de Mo). Agrégation et purge chaque nuit. | P1 | Acquis (Q9) |
| DON-03 | **Journal des événements** : démarrage, changement de mode / réglage / exclusion de pièce (avec origine écran / réseau), codes faux, boost, garde-fou on/off, perte / retour d'un lien, valeurs aberrantes. Rétention 1 an. | P1 | Acquis |
| DON-04 | **Réglages** et mode courant persistés (fichier JSON à côté de la base), relus au démarrage. Les variables d'environnement ne gardent que l'infrastructure (port, MQTT, chemin Matter, `OFV_ECRITURE`). | P1 | Acquis |
| DON-05 | Export CSV de l'historique depuis la page Historique. | P3 | Plus tard |
| DON-06 | Écritures limitées (lot par minute) pour ménager le support. | P1 | Acquis |
| DON-08 | **Support de stockage** des données (base, journal, réglages) : microSD ou **SSD NVMe** s'il est présent sur le HAT M.2, choisi dans les Réglages (CFG-09). | P1 | Acquis |
| DON-09 | Changement de support avec données existantes : **migration à la validation**, avec **barre de progression**. | P1 | Acquis |
| DON-10 | Déroulé de la migration : copie pendant que l'app tourne, courte pause des écritures pour la fin de copie, vérification d'intégrité SQLite, bascule, ancienne copie gardée jusqu'à confirmation (retour arrière possible). Échec → on reste sur l'ancien support, alerte. Support choisi absent au démarrage → repli sur la microSD avec alerte. Un SSD vierge peut être formaté depuis l'interface après confirmation explicite. | P1 | Acquis |
| DON-07 | Publication de l'état de la passerelle sur MQTT (`passerelle/…`) pour une domotique future (Home Assistant). | P3 | Plus tard |
