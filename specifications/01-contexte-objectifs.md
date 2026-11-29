# 1. Contexte et objectifs

## Existant

- Chaudière **Frisquet** (Eco Radio System / Visio, 868 MHz), une zone (Z1), pilotée par un **satellite** radio sur piles
  qui lui envoie toutes les 10 min ambiance, consigne et mode.
- Pièces équipées de **tado X** (5 thermostats : Bureau, Couloir, 3 chambres), joignables en **Matter** via l'Apple TV
  (Thread Border Router). Le programme horaire et les consignes de pièce sont réglés dans **l'app tado**.
- Problème : la chaudière ne voit que la pièce du satellite ; elle ignore les autres pièces et le programme tado.

## Besoin

Remplacer le satellite par une passerelle qui donne à la chaudière une **ambiance et une consigne calculées depuis
toutes les pièces tado**, pour que la chaudière chauffe quand une pièce en a besoin et seulement dans ce cas, et afficher
l'état sur un écran dans le coffret réseau et depuis le réseau local.

## Objectifs

| Id | Objectif | Statut |
|---|---|---|
| OBJ-01 | La chaudière chauffe dès qu'une pièce est sous sa consigne tado, s'arrête quand toutes sont satisfaites | Acquis |
| OBJ-02 | Les consignes et le programme restent réglés **dans tado** uniquement (une seule source de vérité) ; la passerelle ne fait que lire | Acquis (Q1) |
| OBJ-03 | Aucune perte de chauffage en cas de panne : comportement sûr, retour au satellite d'origine possible en 5 min | Acquis |
| OBJ-04 | État lisible d'un coup d'œil : pièces, ambiance envoyée, chaudière, liens | Acquis |
| OBJ-05 | Fonctionne sans Internet (seule l'option sonde Open-Meteo en dépend) | Acquis |

## Phases (jalons)

| Phase | Contenu | Émission 868 MHz | Critère de fin |
|---|---|---|---|
| **P0** (fait) | squelette de l'app, 5 pièces et chaudière simulées, logique testée | non | — |
| **P1 écoute seule** | tado réels par Matter, état chaudière réel via OFV/MQTT, température extérieure Open-Meteo (lecture), ambiance calculée **affichée mais non envoyée**, historique, réglages, installation sur le Pi | non | 7 jours d'affilée sans trou : l'ambiance calculée et la chauffe réelle de la chaudière sont comparables sur l'historique |
| **P2 émission** | OFV en satellite virtuel : l'ambiance et la consigne calculées partent vers la chaudière ; satellite d'origine sans piles ; Frisquet Connect émulé (gaz, eau chaude, départ, pression) | **oui, sur demande explicite**, antenne branchée | 7 jours de chauffe normale, garde-fous testés (coupure Matter, coupure MQTT, coupure Pi) |
| **P3 options** | envoi de la température Open-Meteo à la chaudière comme sonde (loi d'eau), notifications… | oui pour la sonde | au cas par cas |
