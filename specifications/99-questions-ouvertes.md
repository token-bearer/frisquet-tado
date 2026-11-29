# Questions ouvertes

Dans l'ordre de relecture. Ma recommandation est en **gras**. Une fois tranchée, la réponse passe dans le fichier
concerné (statut **Acquis**) et la question est rayée ici.

| # | Question | Options | Touche |
|---|---|---|---|
| ~~Q1~~ | ~~Les consignes et le programme restent-ils uniquement dans tado ?~~ → **Oui, lecture seule** (2026-11-29) | — | OBJ-02, MOD-05, MOD-06 |
| ~~Q2~~ | ~~Quelle consigne envoyer à la chaudière ?~~ → **consigne tado de la pièce pilote**, consigne de repli 20 °C en garde-fou (2026-11-29) | — | REG-04 |
| ~~Q3~~ | ~~Faut-il exclure des pièces ou leur donner un poids ?~~ → **exclusion simple réglable, sans poids** (2026-11-29) | — | REG-02, REG-02b, PG-03 |
| ~~Q4~~ | ~~Quels modes garder dans l'interface ?~~ → **Auto, Hors gel, Arrêt, Boost** ; température hors gel réglable (7 °C par défaut) (2026-11-29) | — | 2.2, PG-03 |
| ~~Q5~~ | ~~Garde-fou quand tous les tado se taisent~~ → **ambiance = consigne de repli + alerte** (2026-11-29) | — | GF-01 |
| ~~Q6~~ | ~~Repli autonome d'OFV si l'app ou le MQTT tombe~~ → **oui, correctif OFV en P2** : ambiance = consigne après 30 min sans message (2026-11-29) | — | GF-04, GF-05, OFV-05, OFV-06 |
| ~~Q7~~ | ~~Accès depuis le réseau local~~ → **lecture libre, actions protégées par un code** ; écran du coffret sans code (2026-11-29) | — | IHM-07 à 09 |
| ~~Q8~~ | ~~Écran la nuit~~ → **veille après 5 min sans toucher, à toute heure, réveil par un tap** (2026-11-29) | — | IHM-06 |
| ~~Q9~~ | ~~Durée de conservation de l'historique~~ → **1 min pendant 30 j, puis horaire 2 ans** (2026-11-29) | — | DON-02, PG-02 |
| ~~Q10~~ | ~~Sauvegarde~~ → **export / import manuel depuis la page Réglages, rien d'automatique** (2026-11-29) | — | EXP-06, PG-03 |

## Points à vérifier sur le terrain (pas des décisions)

- Sujets MQTT réels d'OFV sur un broker (P1).
- Comportement de la chaudière en mode confort permanent avec une consigne qui change (programme tado, changement de pièce pilote) (REG-07, P2).
- Réaction de la chaudière à l'ampleur de l'écart consigne − ambiance, ou seulement à son signe (REG-08, P2).
- Comportement de la chaudière quand le satellite se tait (GF-06, P2).
- Consommation mémoire réelle sur le Pi 5 2 Go (CTR-06).
