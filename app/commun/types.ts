// Types partagés serveur ↔ interface (aucune dépendance).

export type Mode = "auto" | "confort" | "reduit" | "horsgel";

export interface Piece {
  id: string;
  nom: string;
  temperature: number | null;   // °C, résolution 0,01 (Matter localTemperature)
  consigne: number | null;      // °C (occupiedHeatingSetpoint)
  humidite: number | null;      // %
  maj: number | null;           // horodatage ms de la dernière remontée
}

export interface PieceVirtuelle {
  ambiance: number;             // ambiance synthétique envoyée (ou à envoyer) à la chaudière
  consigne: number;             // consigne fixe envoyée
  deficit: number;              // déficit retenu (consigne − température de la pièce pilote), borné
  pilote: string | null;        // id de la pièce la plus en déficit
  gardeFou: boolean;            // vrai si aucune pièce fraîche → ambiance = consigne
  piecesFraiches: number;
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
  boostJusqua: number | null;
  pieces: Piece[];
  virtuelle: PieceVirtuelle;
  chaudiere: Chaudiere;
  liens: { mqtt: boolean; pieces: "simulation" | "matter"; ecritureOfv: boolean };
}
