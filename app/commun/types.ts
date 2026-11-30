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
}

export interface Chaudiere {
  ambianceZ1: number | null;    // vue par OpenFrisquetVisio
  consigneZ1: number | null;
  modeZ1: string | null;
  modeFonctionnement: string | null;
  temperatureExterieure: number | null;
  temperatureECS: number | null;
  temperatureCDC: number | null;
  maj: number | null;
}

export interface Etat {
  heure: number;
  mode: Mode;
  modeAvantBoost: Mode | null;  // mode repris à la fin du boost
  boostJusqua: number | null;
  pieces: PieceAffichee[];
  virtuelle: PieceVirtuelle;
  chaudiere: Chaudiere;
  reglages: Reglages;
  liens: { mqtt: boolean; pieces: "simulation" | "matter"; ecritureOfv: boolean };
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
