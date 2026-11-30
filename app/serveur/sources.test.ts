import { test } from "node:test";
import assert from "node:assert/strict";
import { lireNoeud, type NoeudMatter } from "./sources/matter.ts";
import { demarrerMeteo, lireReponse, PERIMEE_MS, urlOpenMeteo } from "./sources/meteo.ts";
import { Magasin, type Evenement } from "./magasin.ts";
import { appliquerReglages, REGLAGES_DEFAUT } from "./reglages.ts";
import type { Reglages } from "../commun/types.ts";

const T = Date.UTC(2026, 10, 30, 10);
const magasin = (r: Partial<Reglages> = {}, horloge = () => T) => {
  const m = new Magasin({ liens: { mqtt: false, pieces: "matter", chaudiere: "simulation", ecritureOfv: false }, persiste: { reglages: { ...REGLAGES_DEFAUT, ...r }, mode: "auto" }, horloge });
  const journal: Evenement[] = [];
  m.on("journal", (e: Evenement) => journal.push(e));
  return { m, journal };
};

// ---- Matter (tado X : ep0 informations, ep1 thermostat, ep2 humidité, valeurs en centièmes)
const ep = (supported: string[], state: Record<string, Record<string, unknown>>) =>
  ({ behaviors: { supported: Object.fromEntries(supported.map((s) => [s, {}])) }, state });
const tado = (label = ""): NoeudMatter => ({
  id: "peer1", lifecycle: { isConnected: true },
  endpoints: [
    ep(["basicInformation", "powerSource"], { basicInformation: { nodeLabel: label, productName: "Wireless Temperature Sensor X", serialNumber: "VA1234567890" }, powerSource: { batChargeLevel: 0 } }),
    ep(["thermostat"], { thermostat: { localTemperature: 1998, occupiedHeatingSetpoint: 2000 } }),
    ep(["relativeHumidityMeasurement"], { relativeHumidityMeasurement: { measuredValue: 5950 } }),
  ],
});

test("Matter : tado X lu en centièmes, nom par défaut ou nodeLabel, nœud sans thermostat ignoré", () => {
  assert.deepEqual(lireNoeud(tado()), { id: "peer1", nom: "tado peer1", temperature: 19.98, consigne: 20, humidite: 59.5, pile: "ok", serie: "VA1234567890" });
  assert.equal(lireNoeud(tado(" Bureau "))?.nom, "Bureau");
  assert.equal(lireNoeud({ id: "x", lifecycle: { isConnected: true }, endpoints: [ep(["onOff"], {})] }), null);
});

test("CFG-05 : nom choisi pour un nœud, affiché et noté au journal ; nom vide = nom par défaut", () => {
  const { m, journal } = magasin();
  m.majPiece({ ...lireNoeud(tado())!, maj: T });
  m.modifierReglages({ noms: { peer1: "Bureau" } }, "écran du coffret");
  assert.equal(m.instantane().pieces[0].nom, "Bureau");
  assert.equal(journal.at(-1)?.titre, "tado peer1 renommée Bureau");
  m.modifierReglages({ noms: { peer1: "" } });
  assert.equal(m.instantane().pieces[0].nom, "tado peer1");
  assert.ok("erreur" in appliquerReglages(REGLAGES_DEFAUT, { noms: { a: "x".repeat(31) } }));
});

// ---- Open-Meteo
const REPONSE = {
  utc_offset_seconds: 3600,
  current: { temperature_2m: 6.4, weather_code: 3 },
  hourly: { time: [T / 1000, T / 1000 + 3600], temperature_2m: [6.4, 7.1], weather_code: [3, 61] },
  daily: { time: [Date.UTC(2026, 10, 29, 23) / 1000, Date.UTC(2026, 10, 30, 23) / 1000], temperature_2m_min: [2.1, 3], temperature_2m_max: [9.8, 11], weather_code: [3, 61] },
};

test("EXT-01 : URL à 2 décimales, réponse lue (actuel, heures, jours en heure de Paris)", () => {
  const u = new URL(urlOpenMeteo(48.8566, 2.3522));
  assert.deepEqual([u.searchParams.get("latitude"), u.searchParams.get("longitude")], ["48.86", "2.35"]);
  assert.equal(u.searchParams.get("current"), "temperature_2m,weather_code");
  const r = lireReponse(REPONSE);
  assert.deepEqual([r.temperature, r.code], [6.4, 3]);
  assert.deepEqual(r.heures[1], { ts: T + 3_600_000, temperature: 7.1, code: 61 });
  assert.deepEqual(r.jours.map((j) => j.date), ["2026-11-30", "2026-12-01"]);
  assert.throws(() => lireReponse({}));
});

test("CFG-03 : coordonnées arrondies à 2 décimales, bornées, effaçables", () => {
  const r = appliquerReglages(REGLAGES_DEFAUT, { latitude: 48.85661, longitude: -1.234 });
  assert.ok("reglages" in r && r.reglages.latitude === 48.86 && r.reglages.longitude === -1.23);
  assert.ok("erreur" in appliquerReglages(REGLAGES_DEFAUT, { latitude: 91 }));
  const efface = appliquerReglages(REGLAGES_DEFAUT, { latitude: null });
  assert.ok("reglages" in efface && efface.reglages.latitude === null);
});

test("EXT-02 : échec silencieux moins d'1 h, puis signalé une fois, puis retour", async () => {
  let maintenant = T, ok = true;
  const { m, journal } = magasin({ latitude: 48.85, longitude: 2.35 }, () => maintenant);
  const faux = (async () => (ok ? new Response(JSON.stringify(REPONSE)) : new Response("", { status: 503 }))) as typeof fetch;
  const meteo = demarrerMeteo(m, faux, () => maintenant);
  clearInterval(meteo.minuterie);
  await meteo.lire();
  assert.deepEqual([m.instantane().meteo.temperature, m.instantane().meteo.maj], [6.4, T]);
  ok = false;
  maintenant += 30 * 60_000; await meteo.lire();
  assert.equal(m.instantane().meteo.erreur, "HTTP 503");
  assert.equal(journal.filter((e) => e.titre.startsWith("Météo")).length, 0);
  maintenant += PERIMEE_MS; await meteo.lire(); await meteo.lire();
  assert.equal(journal.filter((e) => e.titre.startsWith("Météo : pas de réponse")).length, 1);
  assert.equal(m.instantane().meteo.temperature, 6.4);   // dernière valeur gardée, l'interface la grise (IHM-04)
  ok = true; await meteo.lire();
  assert.equal(journal.at(-1)?.titre, "Météo de nouveau à jour");
});

test("EXT-01 : sans coordonnées ou désactivée, aucune requête", async () => {
  let appels = 0;
  const faux = (async () => { appels++; return new Response(JSON.stringify(REPONSE)); }) as typeof fetch;
  for (const r of [{}, { latitude: 48.85, longitude: 2.35, meteoActive: false }]) {
    const meteo = demarrerMeteo(magasin(r).m, faux);
    clearInterval(meteo.minuterie);
    await meteo.lire();
  }
  assert.equal(appels, 0);
});

// ---- OFV (OFV-01)
test("OFV-01 : sujets attendus « jamais » reçus, puis valeur et heure ; sujet inattendu ajouté", () => {
  const { m } = magasin();
  m.attendreSujetsOfv(["z1/temperatureAmbiante", "z1/mode"]);
  m.majSujetOfv("z1/mode", "auto");
  m.majSujetOfv("radio/rssi", "-71");
  assert.deepEqual(m.instantane().ofv, [
    { sujet: "z1/temperatureAmbiante", attendu: true, valeur: null, maj: null },
    { sujet: "z1/mode", attendu: true, valeur: "auto", maj: T },
    { sujet: "radio/rssi", attendu: false, valeur: "-71", maj: T },
  ]);
});
