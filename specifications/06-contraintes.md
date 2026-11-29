# 6. Contraintes et hors périmètre

## Contraintes imposées

| Id | Contrainte |
|---|---|
| CTR-01 | **Aucune émission 868 MHz sans demande explicite** de l'utilisateur. P1 = réception seule (`OFV_ECRITURE=0`, OFV en satellite Z1 physique, sans Connect, sonde ni satellite virtuel). |
| CTR-02 | Avant toute émission : antenne 868 MHz branchée sur l'IPEX du Heltec. |
| CTR-03 | Bande 868,7–869,2 MHz : rapport cyclique ≤ 0,1 % (≈ 3,6 s/h). Une trame satellite toutes les 10 min (quelques dizaines de ms) en est très loin. Coexistence avec la centrale Verisure (868 MHz) dans le même coffret. |
| CTR-04 | Secrets hors du dépôt : `ofv/secrets.h`, `app/.env`, `outils/matter/.matter-data/`. |
| CTR-05 | Pile : Node ≥ 22.18 + TypeScript sans compilation, Fastify + WebSocket, Svelte 5 / Vite, mqtt, matter.js. Pas de framework supplémentaire sans besoin. |
| CTR-06 | Pi 5 **2 Go** : app + broker + matter.js + Chromium doivent tenir en mémoire avec marge. |
| CTR-07 | Logique radio d'OFV modifiée seulement avec une raison explicite, par correctif local minimal. |
| CTR-08 | Git flow : travail sur `develop`, fusion `develop → main` une fois validé. |

## Hors périmètre

- Programmation horaire dans la passerelle (elle reste dans tado).
- Pilotage des tado (écriture Matter) : la passerelle les lit seulement (Q1).
- Eau chaude sanitaire, zones Z2 / Z3.
- Accès depuis Internet (si besoin : VPN du routeur UniFi, hors de l'app).
- Application mobile native, comptes utilisateurs multiples.
- Lecture Gazpar.
