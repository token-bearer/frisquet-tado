// Point d'entrée : un seul processus = sources de données + logique + API/WebSocket + fichiers de l'interface.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import { MODES, type Categorie, type Gravite, type Mode } from "../commun/types.ts";
import { config } from "./config.ts";
import { Magasin, type Evenement } from "./magasin.ts";
import { BORNES, charger, enregistrer, REGLAGES_DEFAUT } from "./reglages.ts";
import { Base, echantillonner, jourLocal, MIN } from "./base.ts";
import { creerSysteme } from "./systeme.ts";
import { creerEcran } from "./ecran.ts";
import { ecrireSurCle, lireCle, lireSurCle } from "./usb.ts";
import { Sauvegarde } from "./sauvegarde.ts";
import { Acces, codeValide, ecrireCookie, lireCookie } from "./acces.ts";
import type { FastifyReply, FastifyRequest } from "fastify";
import { demarrerOfv, urlSansMdp } from "./ofv.ts";
import { demarrerSimulationPieces, simulerChaudiere } from "./sources/simulation.ts";
import { demarrerMatter } from "./sources/matter.ts";
import { demarrerMeteo } from "./sources/meteo.ts";
import { demarrerPortailOfv } from "./sources/portail-ofv.ts";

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
// événement laissé par un import ou un retour arrière juste avant le redémarrage (la base a changé entre-temps)
const A_NOTER = path.join(config.donnees, "a-noter.json");
try {
  magasin.noter({ categorie: "systeme", gravite: "info", ...JSON.parse(fs.readFileSync(A_NOTER, "utf8")) });
  fs.rmSync(A_NOTER);
} catch { /* rien à noter */ }

const matter = config.sourcePieces === "matter" ? await demarrerMatter(magasin, config.matterStockage) : null;
const sansMatter = config.sourcePieces === "matter"
  ? "le contrôleur Matter n'a pas démarré (voir le Journal), relancer la passerelle"
  : "source des pièces en simulation (SOURCE_PIECES=matter pour appairer)";
if (config.sourcePieces !== "matter") demarrerSimulationPieces(magasin);
demarrerMeteo(magasin);

// Gaz (CON-03) : veille publiée en MQTT (par jour), mois lus dans le portail d'OFV.
const noterGaz = (periode: string, v: Parameters<Base["noterGaz"]>[1]) => {
  try { base.noterGaz(periode, v); } catch (err) { console.error("[base]", err); }
};
if (config.mqttUrl) demarrerOfv(magasin, config.mqttUrl, config.ofvBase, config.ofvEcriture,
  (grandeur, kWh, recu) => noterGaz(jourLocal(recu, -1), { [grandeur]: kWh }));
else simulerChaudiere(magasin);
if (config.ofvPortailUrl && config.ofvPortailMdp)
  demarrerPortailOfv(magasin, config.ofvPortailUrl, config.ofvPortailMdp, (mois) => mois.forEach(({ periode, ...v }) => noterGaz(periode, v)));

setInterval(() => magasin.recalculer(), 15_000);   // pièces muettes, garde-fou et fin de boost même sans nouvelle mesure

// Historique : un lot par minute, calé sur la minute (DON-06), puis agrégation horaire et purge (DON-02).
const echantillon = () => {
  try {
    const t = Date.now();
    base.ecrire(t, echantillonner(magasin.instantane(), t));
    base.entretenir(Date.now());
  } catch (e) {
    console.error("[base]", e);
  }
};
setTimeout(() => { echantillon(); setInterval(echantillon, MIN); }, MIN - (Date.now() % MIN));
async function arreter() {
  base.fermer();
  await matter?.fermer().catch(() => {});
}
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, async () => {
  await arreter();
  process.exit(0);
});
// Redémarrage après import / retour arrière : sur le Pi, l'app sort et systemd la relance. En dev (npm run dev),
// « node --watch » ne relance qu'après un changement de contenu d'un module chargé : app/.redemarrage.js est importé
// en dev seulement, on y écrit, il arrête puis relance l'app.
const TEMOIN = path.join(config.racine, ".redemarrage.js");
if (process.env.REDEMARRAGE_DEV) await import(pathToFileURL(TEMOIN).href).catch(() => {});
async function redemarrer(action: () => void, aNoter: { titre: string; detail?: string; origine?: string }) {
  await arreter();
  action();
  fs.writeFileSync(A_NOTER, JSON.stringify(aNoter));
  if (process.env.REDEMARRAGE_DEV) {          // posé par « npm run dev »
    fs.writeFileSync(TEMOIN, `// redémarrage demandé ${new Date().toISOString()}\n`);
    setTimeout(() => process.exit(0), 10_000);   // si --watch n'a pas relancé entre-temps
  } else process.exit(0);
}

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

// Rétroéclairage (IHM-06) : piloté par la veille de l'écran du coffret seulement ; rallumé à chaque démarrage pour ne
// jamais laisser un écran noir après un redémarrage survenu pendant la veille.
const ecran = creerEcran();
{ const err = ecran.regler(true); if (err) magasin.noter({ categorie: "systeme", gravite: "warn", titre: "Écran du coffret", detail: err }); }
app.post<{ Body: { allume: boolean } }>("/api/ecran", async (req, rep) => {
  if (!estLocal(req.ip)) return rep.code(403).send({ erreur: "réservé à l'écran du coffret" });
  if (typeof req.body?.allume !== "boolean") return rep.code(400).send({ erreur: "allume (booléen) attendu" });
  const erreur = ecran.regler(req.body.allume);
  return erreur ? rep.code(500).send({ erreur }) : { allume: ecran.allume, disponible: ecran.disponible };
});
const systeme = creerSysteme(config.racine, config.donnees);

// ---- Sauvegarde (EXP-06) : code demandé à chaque fois, même depuis l'écran du coffret (clés Matter dans l'archive)
const sauvegarde = new Sauvegarde({
  donnees: config.donnees, matter: config.matterStockage,
  version: JSON.parse(fs.readFileSync(path.join(config.racine, "package.json"), "utf8")).version,
  copierBase: (f) => base.copier(f),
});
const dateFr = (ms: number) => new Date(ms).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
app.addContentTypeParser(["application/octet-stream", "application/gzip", "application/x-gzip"], { parseAs: "buffer", bodyLimit: 512 * 1024 * 1024 },
  (_req, corps, fini) => fini(null, corps));
function codeRefuse(code: unknown, ip: string) {
  const r = acces.verifier(String(code ?? ""), origine(ip));
  return "erreur" in r ? r : null;
}
app.get("/api/sauvegarde", async () => ({ ...sauvegarde.etat(), codeDefini: acces.etat().codeDefini }));
app.post<{ Body: { code: string; historique: boolean } }>("/api/sauvegarde/export", async (req, rep) => {
  const refus = codeRefuse(req.body?.code, req.ip);
  if (refus) return rep.code(refus.attente ? 429 : 401).send(refus);
  const historique = req.body?.historique !== false;
  const { fichier, nom } = await sauvegarde.exporter(historique, magasin.instantane().pieces.length);
  magasin.noter({ categorie: "systeme", gravite: "info", titre: `Sauvegarde exportée${historique ? "" : " sans historique"}`, detail: nom, origine: origine(req.ip) });
  const flux = fs.createReadStream(fichier);
  flux.on("close", () => fs.rmSync(fichier, { force: true }));
  return rep.header("content-type", "application/gzip").header("content-disposition", `attachment; filename="${nom}"`).send(flux);
});
app.post<{ Body: Buffer }>("/api/sauvegarde/import", async (req, rep) => {
  const refus = codeRefuse(req.headers["x-code-acces"], req.ip);
  if (refus) return rep.code(refus.attente ? 429 : 401).send(refus);
  if (!Buffer.isBuffer(req.body) || !req.body.length) return rep.code(400).send({ erreur: "archive attendue (application/octet-stream)" });
  let nom = "archive.tar.gz";
  try { nom = decodeURIComponent(String(req.headers["x-nom-fichier"] ?? nom)).slice(0, 120); } catch { /* nom illisible */ }
  const r = await sauvegarde.preparer(req.body, nom);
  return "erreur" in r ? rep.code(400).send(r) : r;
});
// Clé USB (CFG-07) : seulement depuis l'écran du coffret ; le code reste demandé pour l'export et l'import (EXP-06b).
const horsCoffret = (req: FastifyRequest, rep: FastifyReply) =>
  estLocal(req.ip) ? null : rep.code(403).send({ erreur: "clé USB : seulement depuis l'écran du coffret" });
app.get("/api/usb", async (req, rep) => horsCoffret(req, rep) ?? { cle: await lireCle() });
app.post<{ Body: { code: string; historique: boolean } }>("/api/sauvegarde/usb/export", async (req, rep) => {
  if (horsCoffret(req, rep)) return rep;
  const refus = codeRefuse(req.body?.code, req.ip);
  if (refus) return rep.code(refus.attente ? 429 : 401).send(refus);
  const historique = req.body?.historique !== false;
  const { fichier, nom } = await sauvegarde.exporter(historique, magasin.instantane().pieces.length);
  try {
    const r = await ecrireSurCle(fichier, nom);
    if ("erreur" in r) return rep.code(400).send(r);
    magasin.noter({ categorie: "systeme", gravite: "info", titre: `Sauvegarde exportée sur clé USB${historique ? "" : " sans historique"}`, detail: r.nom, origine: origine(req.ip) });
    return r;
  } finally {
    fs.rmSync(fichier, { force: true });
  }
});
app.post<{ Body: { code: string; nom: string } }>("/api/sauvegarde/usb/import", async (req, rep) => {
  if (horsCoffret(req, rep)) return rep;
  const refus = codeRefuse(req.body?.code, req.ip);
  if (refus) return rep.code(refus.attente ? 429 : 401).send(refus);
  const nom = String(req.body?.nom ?? "");
  const contenu = await lireSurCle(nom);
  if (!Buffer.isBuffer(contenu)) return rep.code(400).send(contenu);
  const r = await sauvegarde.preparer(contenu, nom);
  return "erreur" in r ? rep.code(400).send(r) : r;
});
app.post<{ Body: { jeton: string } }>("/api/sauvegarde/appliquer", async (req, rep) => {
  const jeton = String(req.body?.jeton ?? "");
  if (!sauvegarde.jetonValide(jeton)) return rep.code(400).send({ erreur: "import inconnu ou expiré : renvoyer l'archive" });
  const o = origine(req.ip);      // lu avant la réponse : la requête n'est plus utilisable ensuite
  rep.send({ redemarrage: true });
  setTimeout(() => redemarrer(() => sauvegarde.appliquer(jeton), { titre: "Sauvegarde importée", detail: "état d'avant gardé pour un retour arrière", origine: o }), 300);
  return rep;
});
app.post<{ Body: { code: string } }>("/api/sauvegarde/revenir", async (req, rep) => {
  const refus = codeRefuse(req.body?.code, req.ip);
  if (refus) return rep.code(refus.attente ? 429 : 401).send(refus);
  const { precedent } = sauvegarde.etat();
  if (!precedent) return rep.code(400).send({ erreur: "aucun état d'avant import" });
  const o = origine(req.ip);
  rep.send({ redemarrage: true });
  setTimeout(() => redemarrer(() => sauvegarde.revenir(), { titre: "Retour à l'état d'avant l'import", detail: `état du ${dateFr(precedent)}`, origine: o }), 300);
  return rep;
});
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
  if (!matter) return rep.code(409).send({ erreur: sansMatter });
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
  if (!matter) return rep.code(409).send({ erreur: sansMatter });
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

// Gaz par jour et par mois, en kWh (CON-03) : quelques centaines de lignes au plus, filtrées par l'interface.
app.get("/api/gaz", async () => base.gaz());
app.get("/api/continuite", async () => base.continuite(Date.now()));   // critère de fin de P1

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
console.log(`[app] http://localhost:${config.port}  pièces=${config.sourcePieces}  mqtt=${config.mqttUrl ? urlSansMdp(config.mqttUrl) : "non (chaudière simulée)"}  écriture OFV=${config.ofvEcriture ? "OUI" : "non"}  données=${config.donnees}`);
