// Configuration par variables d'environnement (fichier .env facultatif, voir .env.example).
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
  consigneFixe: nombre(env.CONSIGNE_FIXE, 20),
  gardeFouMs: nombre(env.GARDE_FOU_MIN, 30) * 60_000,
};
