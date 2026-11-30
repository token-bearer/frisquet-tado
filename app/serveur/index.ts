// Point d'entrée : un seul processus = sources de données + logique + API/WebSocket + fichiers de l'interface.
import fs from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import { MODES, type Categorie, type Gravite, type Mode } from "../commun/types.ts";
import { config } from "./config.ts";
import { Magasin, type Evenement } from "./magasin.ts";
import { BORNES, charger, enregistrer, REGLAGES_DEFAUT } from "./reglages.ts";
import { Base, echantillonner, MIN } from "./base.ts";
import { creerSysteme } from "./systeme.ts";
import { Acces, codeValide, ecrireCookie, lireCookie } from "./acces.ts";
import type { FastifyReply, FastifyRequest } from "fastify";
import { demarrerOfv } from "./ofv.ts";
import { demarrerSimulationPieces, simulerChaudiere } from "./sources/simulation.ts";
import { demarrerMatter } from "./sources/matter.ts";
import { demarrerMeteo } from "./sources/meteo.ts";

const FICHIER_REGLAGES = path.join(config.donnees, "reglages.json");
const persiste = charger(FICHIER_REGLAGES);
const magasin = new Magasin({
  liens: { mqtt: false, pieces: config.sourcePieces, chaudiere: config.mqttUrl ? "mqtt" : "simulation", ecritureOfv: config.ofvEcriture },
  persiste,
  enregistrer: (p) => enregistrer(FICHIER_REGLAGES, p),
});

// Base SQLite à côté des réglages (DON-01 à 03) ; journal en base et en console (journal systemd sur le Pi).
const base = new Base(path.join(config.donnees, "frisquet.db"));
magasin.on("journal", (e: Evenement) => {
  try { base.noter(e); } catch (err) { console.error("[base]", err); }
  console.log(`[journal] ${e.gravite.padEnd(6)} ${e.titre}${e.detail ? ` — ${e.detail}` : ""}${e.origine ? ` (${e.origine})` : ""}`);
});
if (persiste.anomalie) magasin.noter({ categorie: "systeme", gravite: "warn", titre: "Réglages", detail: persiste.anomalie });
magasin.noter({ categorie: "systeme", gravite: "info", titre: "Démarrage de la passerelle", detail: `mode repris : ${persiste.mode} (MOD-07)` });

const matter = config.sourcePieces === "matter" ? await demarrerMatter(magasin, config.matterStockage) : null;
if (config.sourcePieces !== "matter") demarrerSimulationPieces(magasin);
demarrerMeteo(magasin);

if (config.mqttUrl) demarrerOfv(magasin, config.mqttUrl, config.ofvBase, config.ofvEcriture);
else simulerChaudiere(magasin);

setInterval(() => magasin.recalculer(), 15_000);   // pièces muettes, garde-fou et fin de boost même sans nouvelle mesure

// Historique : un lot par minute, calé sur la minute (DON-06), puis agrégation horaire et purge (DON-02).
const echantillon = () => {
  try {
    base.ecrire(Date.now(), echantillonner(magasin.instantane()));
    base.entretenir(Date.now());
  } catch (e) {
    console.error("[base]", e);
  }
};
setTimeout(() => { echantillon(); setInterval(echantillon, MIN); }, MIN - (Date.now() % MIN));
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, async () => {
  base.fermer();
  await matter?.fermer().catch(() => {});
  process.exit(0);
});

// X-Forwarded-For n'est cru que s'il vient de la machine elle-même (proxy Vite en dev) : un appareil du réseau
// reste vu avec sa vraie adresse et ne peut pas se faire passer pour l'écran du coffret.
const app = Fastify({ logger: { level: "warn" }, trustProxy: ["127.0.0.1", "::1"] });
await app.register(fastifyWebsocket);

// Origine des actions pour le journal : l'écran du coffret (localhost) ou l'adresse réseau (IHM-07).
const origine = (ip: string) => (estLocal(ip) ? "écran du coffret" : `réseau · ${ip}`);

// Code d'accès (IHM-07 à 09) : actions protégées depuis le réseau, libres depuis l'écran du coffret.
const estLocal = (ip: string) => ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
const acces = new Acces(path.join(config.donnees, "acces.json"),
  (gravite, titre, o) => magasin.noter({ categorie: "acces", gravite, titre, origine: o }));
async function proteger(req: FastifyRequest, rep: FastifyReply) {
  if (estLocal(req.ip) || acces.jetonValide(lireCookie(req.headers.cookie))) return;
  return rep.code(401).send({ code: "code_requis", erreur: acces.etat().codeDefini ? "code d'accès requis" : "aucun code défini : le créer sur l'écran du coffret" });
}
app.get("/api/acces", async (req) => ({ ...acces.etat(), local: estLocal(req.ip), autorise: estLocal(req.ip) || acces.jetonValide(lireCookie(req.headers.cookie)) }));
app.post<{ Body: { code: string } }>("/api/acces", async (req, rep) => {
  const r = acces.essayer(String(req.body?.code ?? ""), origine(req.ip));
  if ("jeton" in r) return rep.header("set-cookie", ecrireCookie(r.jeton)).send({ ok: true });
  return rep.code(r.attente ? 429 : 401).send(r);
});
app.post<{ Body: { code: string } }>("/api/acces/code", async (req, rep) => {
  if (!estLocal(req.ip)) return rep.code(403).send({ erreur: "le code se change uniquement depuis l'écran du coffret" });
  if (!codeValide(req.body?.code)) return rep.code(400).send({ erreur: "code de 4 à 6 chiffres attendu" });
  acces.changer(req.body.code, origine(req.ip));
  return acces.etat();
});

app.get("/api/etat", async () => magasin.instantane());
const systeme = creerSysteme(config.racine, config.donnees);
app.get("/api/systeme", async () => systeme());

app.post<{ Body: { mode: Mode } }>("/api/mode", { preHandler: proteger }, async (req, rep) => {
  if (!MODES.includes(req.body?.mode)) return rep.code(400).send({ erreur: `mode attendu : ${MODES.join(", ")}` });
  magasin.choisirMode(req.body.mode, origine(req.ip));
  return magasin.instantane();
});
app.delete("/api/boost", { preHandler: proteger }, async (req) => {
  magasin.arreterBoost(origine(req.ip));
  return magasin.instantane();
});

app.get("/api/reglages", async () => magasin.instantane().reglages);
app.patch<{ Body: Record<string, unknown> }>("/api/reglages", { preHandler: proteger }, async (req, rep) => {
  if (!req.body || typeof req.body !== "object") return rep.code(400).send({ erreur: "objet de réglages attendu" });
  const { erreur } = magasin.modifierReglages(req.body, origine(req.ip));
  return erreur ? rep.code(400).send({ erreur }) : magasin.instantane().reglages;
});
// Régulation : retour aux valeurs par défaut (les exclusions, noms et position météo ne bougent pas).
app.post("/api/reglages/defaut", { preHandler: proteger }, async (req) => {
  const numeriques = Object.fromEntries(Object.keys(BORNES).map((k) => [k, REGLAGES_DEFAUT[k as keyof typeof BORNES]]));
  magasin.modifierReglages(numeriques, origine(req.ip));
  return magasin.instantane().reglages;
});

// CFG-05 : appairer un tado X (code d'appairage manuel à 11 chiffres) ou retirer un nœud. Source Matter seulement.
app.post<{ Body: { code: string } }>("/api/matter/appairage", { preHandler: proteger }, async (req, rep) => {
  if (!matter) return rep.code(409).send({ erreur: "source des pièces en simulation (SOURCE_PIECES=matter pour appairer)" });
  const code = String(req.body?.code ?? "").replace(/[-\s]/g, "");
  if (!/^\d{11}$/.test(code)) return rep.code(400).send({ erreur: "code d'appairage à 11 chiffres attendu" });
  try {
    return await matter.appairer(code, origine(req.ip));
  } catch (e) {
    magasin.noter({ categorie: "lien", gravite: "warn", titre: "Appairage d'un tado échoué", detail: (e as Error).message, origine: origine(req.ip) });
    return rep.code(502).send({ erreur: (e as Error).message });
  }
});
app.delete<{ Params: { id: string } }>("/api/pieces/:id", { preHandler: proteger }, async (req, rep) => {
  if (!matter) return rep.code(409).send({ erreur: "source des pièces en simulation" });
  try {
    await matter.retirer(req.params.id, origine(req.ip));
    return magasin.instantane();
  } catch (e) {
    return rep.code(404).send({ erreur: (e as Error).message });
  }
});

app.post<{ Params: { id: string }; Body: { exclue: boolean } }>("/api/pieces/:id/exclusion", { preHandler: proteger }, async (req, rep) => {
  if (typeof req.body?.exclue !== "boolean") return rep.code(400).send({ erreur: "exclue : booléen attendu" });
  if (!magasin.instantane().pieces.some((p) => p.id === req.params.id)) return rep.code(404).send({ erreur: "pièce inconnue" });
  magasin.exclure(req.params.id, req.body.exclue, origine(req.ip));
  return magasin.instantane();
});

// Historique d'un sujet (id de pièce, « chaudiere », « meteo ») : debut, fin, pas en ms (DON-01, DON-02).
app.get<{ Querystring: Record<string, string> }>("/api/historique", async (req, rep) => {
  const q = req.query, maintenant = Date.now();
  if (!q.sujet) return rep.code(400).send({ erreur: "sujet attendu" });
  const fin = q.fin ? Number(q.fin) : maintenant, debut = q.debut ? Number(q.debut) : fin - 24 * 60 * MIN;
  const r = base.lire(q.sujet, debut, fin, q.pas ? Number(q.pas) : 15 * MIN, maintenant);
  return "erreur" in r ? rep.code(400).send(r) : r;
});

// Journal (DON-03), du plus récent au plus ancien : categorie=a,b gravite=alerte avant=<id> limite=200.
app.get<{ Querystring: Record<string, string> }>("/api/journal", async (req) => {
  const q = req.query, liste = <T,>(v?: string) => (v ? (v.split(",") as T[]) : undefined);
  const nombre = (v?: string) => (v && Number.isFinite(Number(v)) ? Number(v) : undefined);
  return base.journal({
    avant: nombre(q.avant), limite: nombre(q.limite),
    categories: liste<Categorie>(q.categorie), gravites: liste<Gravite>(q.gravite),
  });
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
console.log(`[app] http://localhost:${config.port}  pièces=${config.sourcePieces}  mqtt=${config.mqttUrl || "non (chaudière simulée)"}  écriture OFV=${config.ofvEcriture ? "OUI" : "non"}  données=${config.donnees}`);
