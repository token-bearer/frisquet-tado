// Point d'entrée : un seul processus = sources de données + logique + API/WebSocket + fichiers de l'interface.
import fs from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import type { Mode } from "../commun/types.ts";
import { config } from "./config.ts";
import { Magasin } from "./magasin.ts";
import { demarrerOfv } from "./ofv.ts";
import { demarrerSimulationPieces, simulerChaudiere } from "./sources/simulation.ts";
import { demarrerMatter } from "./sources/matter.ts";

const magasin = new Magasin({ mqtt: false, pieces: config.sourcePieces, ecritureOfv: config.ofvEcriture });

if (config.sourcePieces === "matter") await demarrerMatter(magasin, config.matterStockage);
else demarrerSimulationPieces(magasin);

if (config.mqttUrl) demarrerOfv(magasin, config.mqttUrl, config.ofvBase, config.ofvEcriture);
else simulerChaudiere(magasin);

setInterval(() => magasin.recalculer(), 60_000);   // garde-fou et fin de boost même sans nouvelle mesure

const app = Fastify({ logger: { level: "warn" } });
await app.register(fastifyWebsocket);

app.get("/api/etat", async () => magasin.instantane());

const MODES: Mode[] = ["auto", "confort", "reduit", "horsgel"];
app.post<{ Body: { mode: Mode } }>("/api/mode", async (req, rep) => {
  if (!MODES.includes(req.body?.mode)) return rep.code(400).send({ erreur: `mode attendu : ${MODES.join(", ")}` });
  magasin.choisirMode(req.body.mode);
  return magasin.instantane();
});
app.post<{ Body: { actif: boolean } }>("/api/boost", async (req) => {
  magasin.boost(Boolean(req.body?.actif));
  return magasin.instantane();
});

app.get("/ws", { websocket: true }, (socket) => {
  const envoyer = () => socket.send(JSON.stringify(magasin.instantane()));
  envoyer();
  magasin.on("change", envoyer);
  socket.on("close", () => magasin.off("change", envoyer));
});

const DIST = path.join(config.racine, "web/dist");
if (fs.existsSync(DIST)) await app.register(fastifyStatic, { root: DIST });
else app.get("/", async () => "Interface non compilée : npm run build (ou npm run dev → http://localhost:5173)");

await app.listen({ port: config.port, host: config.host });
console.log(`[app] http://localhost:${config.port}  pièces=${config.sourcePieces}  mqtt=${config.mqttUrl || "non (chaudière simulée)"}  écriture OFV=${config.ofvEcriture ? "OUI" : "non"}`);
