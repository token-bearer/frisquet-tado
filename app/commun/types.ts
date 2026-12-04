// Types partagés serveur ↔ interface (aucune dépendance).

// Modes de la passerelle (MOD-01 à 05) : Confort / Réduit supprimés, le programme reste dans tado.
export type Mode = "auto" | "horsgel" | "arret" | "boost";
export const MODES: readonly Mode[] = ["auto", "horsgel", "arret", "boost"];

export interface Piece {
  id: string;
  nom: string;
  temperature: number | null;   // °C, résolution 0,01 (Matter localTemperature)
  consigne: number | null;      // °C (occupiedHeatingSetpoint)
  humidite: number | null;      // %
  maj: number | null;           // horodatage ms de la dernière mesure acceptée
  pile?: "ok" | "faible" | "critique" | null;   // Matter powerSource.batChargeLevel
  serie?: string | null;        // numéro de série (Matter basicInformation.serialNumber), pour reconnaître le thermostat
}

// Pièce telle que l'interface la reçoit : mesure + état calculé.
export interface PieceAffichee extends Piece {
  exclue: boolean;              // exclue du calcul par l'utilisateur (REG-02b)
  muette: boolean;              // pas de mesure depuis « pièce muette après » (REG-05)
}

export interface PieceVirtuelle {
  ambiance: number;             // ambiance envoyée (ou à envoyer, en P1) à la chaudière, au 0,1 °C
  consigne: number;             // consigne envoyée
  deficit: number;              // retard retenu = consigne − ambiance, borné (REG-03)
  cible: string | null;         // id de la pièce cible (la plus en retard), null sans pièce retenue
  gardeFou: boolean;            // aucune pièce retenue (GF-01) : ambiance = consigne
  piecesRetenues: number;       // pièces à jour et non exclues
  mode: Mode;                   // mode appliqué au calcul
}

// Réglages persistés (DON-04), modifiables dans la page Réglages (CFG-01, CFG-02, CFG-05).
export interface Reglages {
  consigneRepli: number;        // °C, garde-fou (REG-04)
  horsGel: number;              // °C (MOD-02)
  boostMin: number;             // min (MOD-04)
  muetteMin: number;            // min (REG-05)
  deficitMin: number;           // °C, borne basse du retard (REG-03)
  deficitMax: number;           // °C, borne haute du retard (REG-03)
  veilleMin: number;            // min (IHM-06)
  exclues: string[];            // ids des pièces exclues (REG-02b)
  noms: Record<string, string>; // nom affiché par id de nœud Matter (CFG-05)
  meteoActive: boolean;         // lecture Open-Meteo (CFG-03, EXT-01)
  lieu: string | null;          // commune retenue (code postal et ville), jamais l'adresse complète
  latitude: number | null;      // arrondies à 2 décimales ; null = pas encore réglées
  longitude: number | null;
}

// Météo Open-Meteo (EXT-01) : actuelle et prévision ; `maj` = dernière réponse (périmée après 1 h, EXT-02).
export interface Meteo {
  temperature: number | null;
  code: number | null;          // code WMO du temps
  heures: { ts: number; temperature: number; code: number }[];   // prochaines heures
  jours: { date: string; min: number; max: number; code: number }[];   // aujourd'hui et demain
  maj: number | null;
  erreur: string | null;        // dernière erreur de lecture
}

// Liaison OpenFrisquetVisio (OFV-01, OFV-02) : sujets reçus, « jamais » pour un sujet attendu non reçu.
export interface SujetOfv {
  sujet: string;                // sans la base (ex. « z1/temperatureAmbiante »)
  attendu: boolean;
  valeur: string | null;
  maj: number | null;
}

export interface Chaudiere {
  ambianceZ1: number | null;    // vue par OpenFrisquetVisio
  consigneZ1: number | null;
  modeZ1: string | null;
  etat: string | null;          // « Chauffage », « Chauffage ECS », « Veille », « Fonctionnement » (sans Connect), « Inconnu »
  temperatureExterieure: number | null;
  // Frisquet Connect émulé par OFV (CON-02) : lectures 3 fois par 10 min, consommations et mode ECS toutes les heures
  temperatureECS: number | null;
  temperatureCDC: number | null;          // corps de chauffe
  departZ1: number | null;                // départ chauffage zone 1
  consigneDepartZ1: number | null;
  pression: number | null;                // bar
  fumees: number | null;                  // °C
  puissanceChauffage: number | null;      // kW instantanés
  puissanceECS: number | null;
  gazHierChauffage: number | null;        // kWh de la veille
  gazHierECS: number | null;
  modeECS: string | null;
  maj: number | null;
}

// Consommation de gaz estimée par la chaudière (Connect, CON-03), en kWh : par jour (« veille » publiée en MQTT, gardée
// par l'app) et par mois (année en cours et précédente, lues dans le portail d'OFV). Pas de détail par heure.
export interface ConsoGaz { chauffage: number | null; ecs: number | null }
export interface Gaz { jours: ({ jour: string } & ConsoGaz)[]; mois: ({ mois: string } & ConsoGaz)[] }

// Critère de fin de P1 (7 jours d'affilée sans trou) : par jour local, créneaux de 15 min écoulés et complets (chauffe
// réelle connue, aucune pièce muette), accord entre demande calculée et chauffe réelle (0 à 1, null sans comparaison).
export interface JourContinuite { jour: string; creneaux: number; complets: number; accord: number | null; enCours: boolean }
export interface Continuite { jours: JourContinuite[]; serie: number }

export interface Etat {
  heure: number;
  mode: Mode;
  modeAvantBoost: Mode | null;  // mode repris à la fin du boost
  boostJusqua: number | null;
  pieces: PieceAffichee[];
  virtuelle: PieceVirtuelle;
  chaudiere: Chaudiere;
  meteo: Meteo;
  ofv: SujetOfv[];
  reglages: Reglages;
  liens: { mqtt: boolean; pieces: "simulation" | "matter"; chaudiere: "simulation" | "mqtt"; ecritureOfv: boolean };
}

// Journal des événements (DON-03).
export type Gravite = "info" | "warn" | "alerte" | "retour";
export type Categorie = "mode" | "reglage" | "lien" | "valeur" | "acces" | "systeme";
export interface Evenement {
  id?: number;                  // attribué par la base
  heure: number;
  categorie: Categorie;
  gravite: Gravite;
  titre: string;
  detail?: string;
  origine?: string;             // « écran du coffret », adresse réseau…
}

// Historique d'un sujet (pièce, « chaudiere », « meteo ») sur une période (DON-01, DON-02) :
// par grandeur, des points [début du seau (ms), moyenne, min, max].
export type Point = [number, number, number, number];
export interface Historique {
  sujet: string;
  debut: number;
  fin: number;
  pas: number;                  // ms, durée d'un seau
  source: "minute" | "heure";   // détail 1 min (30 j) ou moyennes horaires (2 ans)
  series: Record<string, Point[]>;
}

// Carte « Passerelle » du Diagnostic (PG-04) : null quand la mesure n'existe pas sur la machine.
export interface Systeme {
  version: string;
  commit: string | null;
  dateCommit: number | null;
  demarrageApp: number;
  demarrageMachine: number;
  temperatureCpu: number | null;   // °C (Linux)
  charge: number;                  // % (charge moyenne 1 min / nombre de cœurs)
  memoire: { totale: number; libre: number; app: number };   // octets
  stockage: { total: number; libre: number; donnees: number | null; support: string | null } | null;
  plateforme: string;
  hote: string;
  adresses: string[];              // IPv4 du coffret
  fuseau: string;                  // fuseau horaire du processus (Europe/Paris)
  // CFG-04, lecture seule (Linux ; null ailleurs) : interface de la route par défaut et heure système
  reseau: { interface: string; dhcp: boolean; adresse: string | null; masque: string | null; passerelle: string;
    mac: string | null; dns: string[] } | null;
  ntp: { synchronise: boolean; serveur: string | null } | null;
}

type Numerique = "consigneRepli" | "horsGel" | "boostMin" | "muetteMin" | "deficitMin" | "deficitMax" | "veilleMin";

// Bornes et pas des réglages numériques (mêmes que la maquette Réglages), partagés avec l'interface.
export const BORNES: Record<Numerique, { min: number; max: number; pas: number }> = {
  consigneRepli: { min: 15, max: 23, pas: 0.5 },
  horsGel: { min: 5, max: 12, pas: 0.5 },
  boostMin: { min: 15, max: 120, pas: 15 },
  muetteMin: { min: 10, max: 120, pas: 5 },
  deficitMin: { min: -5, max: 0, pas: 0.5 },
  deficitMax: { min: 1, max: 8, pas: 0.5 },
  veilleMin: { min: 1, max: 30, pas: 1 },
};

// Libellés et unités pour le journal et l'interface.
export const LIBELLES: Record<keyof typeof BORNES, [string, string]> = {
  consigneRepli: ["Consigne de repli", "°C"], horsGel: ["Hors gel", "°C"], boostMin: ["Durée du boost", "min"],
  muetteMin: ["Pièce muette après", "min"], deficitMin: ["Retard minimal", "°C"], deficitMax: ["Retard maximal", "°C"],
  veilleMin: ["Mise en veille après", "min"],
};
