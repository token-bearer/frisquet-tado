// Configuration d'infrastructure par variables d'environnement (fichier .env facultatif, voir .env.example).
// Les réglages de régulation sont dans donnees/reglages.json, modifiables dans l'interface (DON-04).
import path from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;
const nombre = (v: string | undefined, defaut: number) => (v === undefined || v === "" ? defaut : Number(v));

export const config = {
  racine: RACINE,
  port: nombre(env.PORT, 8080),
  host: env.HOST || "0.0.0.0",
  sourcePieces: (env.SOURCE_PIECES === "matter" ? "matter" : "simulation") as "matter" | "simulation",
  matterStockage: path.resolve(RACINE, env.MATTER_STOCKAGE || "../outils/matter/.matter-data"),
  mqttUrl: env.MQTT_URL || "",
  ofvBase: env.OFV_BASE || "frisquet",
  ofvEcriture: env.OFV_ECRITURE === "1",
  // Portail d'OFV, pour les consommations de gaz par mois (CON-03) ; vide = pas de lecture
  ofvPortailUrl: env.OFV_PORTAIL_URL || "",
  ofvPortailMdp: env.OFV_PORTAIL_MDP || "",
  // Données : réglages JSON (et, au lot 2, base SQLite et journal). Sur le Pi : microSD ou SSD (DON-08).
  donnees: path.resolve(RACINE, env.DOSSIER_DONNEES || "donnees"),
};
