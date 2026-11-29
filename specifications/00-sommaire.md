# Cahier des charges — passerelle Frisquet ↔ tado X

Version **v1** du 2026-11-29 : v0 rédigée à partir de l'existant (docs/, maquette, squelette de `app/`), puis questions Q1 à Q10
tranchées avec l'utilisateur, puis relecture complète des exigences proposées : **tout est Acquis**, cahier validé.
Rien n'est développé au-delà du squelette tant que ce cahier n'est pas validé.

| Fichier | Contenu |
|---|---|
| [01-contexte-objectifs.md](01-contexte-objectifs.md) | besoin, objectifs, phases (jalons) |
| [02-regulation.md](02-regulation.md) | pièce virtuelle, modes, boost, garde-fous, liaison chaudière, température extérieure |
| [03-interface.md](03-interface.md) | écran 5" en kiosk, accès réseau, pages |
| [04-donnees.md](04-donnees.md) | historique, journal, réglages persistants |
| [05-exploitation.md](05-exploitation.md) | installation, démarrage, mises à jour, sauvegarde, secours |
| [06-contraintes.md](06-contraintes.md) | contraintes imposées, hors périmètre |
| [99-questions-ouvertes.md](99-questions-ouvertes.md) | décisions à prendre, dans l'ordre de relecture |

## Conventions

- Exigence = identifiant `XXX-nn` + phase + statut.
- **Phase** : `P1` écoute seule, `P2` émission vers la chaudière, `P3` options (voir 01).
- **Statut** : **Acquis** (décidé, déjà écrit dans docs/ ou CLAUDE.md), **Proposé** (ma proposition, à valider),
  **À décider** (renvoie à une question de 99), **Plus tard**.
- Un comportement radio non confirmé par une capture corrélée est marqué **hypothèse**.
