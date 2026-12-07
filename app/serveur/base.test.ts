import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Base, echantillonner, HEURE, JOUR, jourLocal, MIN } from "./base.ts";
import { Magasin } from "./magasin.ts";
import { REGLAGES_DEFAUT } from "./reglages.ts";
import type { Evenement, Historique } from "../commun/types.ts";

const H = Date.UTC(2026, 10, 30, 8);   // une heure ronde
const ok = (r: Historique | { erreur: string }) => { assert.ok(!("erreur" in r), JSON.stringify(r)); return r as Historique; };
const ev = (heure: number, titre: string, o: Partial<Evenement> = {}): Evenement =>
  ({ heure, categorie: "mode", gravite: "info", titre, ...o });

test("DON-01 : échantillon de l'état — pièce muette et valeurs absentes ignorées, chauffe 0/1", () => {
  const m = new Magasin({ liens: { mqtt: false, pieces: "simulation", chaudiere: "simulation", ecritureOfv: false }, persiste: { reglages: REGLAGES_DEFAUT, mode: "auto" }, horloge: () => H });
  m.majPiece({ id: "a", nom: "A", temperature: 18, consigne: 20, humidite: null, maj: H });
  m.majPiece({ id: "b", nom: "B", temperature: 15, consigne: 20, humidite: 50, maj: H - 40 * MIN });
  m.majChaudiere({ temperatureExterieure: 6.2 });
  m.majMeteo({ temperature: 4.5, maj: H - 10 * MIN });
  const l = echantillonner(m.instantane());
  const cles = l.map((x) => `${x.sujet}.${x.grandeur}`);
  assert.ok(cles.includes("a.temperature") && cles.includes("a.consigne"));
  assert.ok(!cles.includes("a.humidite"));
  assert.ok(!cles.some((c) => c.startsWith("b.")));
  assert.equal(l.find((x) => x.grandeur === "chauffe")?.valeur, 1);
  assert.equal(l.find((x) => x.sujet === "meteo")?.valeur, 4.5);
  assert.equal(l.find((x) => x.grandeur === "exterieur" && x.sujet === "chaudiere")?.valeur, 6.2);
});

test("DON-01 : écriture par minute, lecture en seaux (moyenne, min, max), base relue après fermeture", () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "frisquet-"));
  const f = path.join(dossier, "frisquet.db");
  let b = new Base(f);
  for (let i = 0; i < 10; i++) b.ecrire(H + i * MIN + 12_345, [{ sujet: "a", grandeur: "temperature", valeur: i }]);
  b.fermer();
  b = new Base(f);
  const r = ok(b.lire("a", H, H + 10 * MIN, 5 * MIN, H + 10 * MIN));
  assert.equal(r.source, "minute");
  assert.deepEqual(r.series.temperature, [[H, 2, 0, 4], [H + 5 * MIN, 7, 5, 9]]);
  b.fermer();
  fs.rmSync(dossier, { recursive: true });
});

test("DON-02 : moyennes horaires des heures complètes, rattrapage idempotent, lecture ancienne pondérée", () => {
  const b = new Base(":memory:");
  for (let i = 0; i < 60; i++) b.ecrire(H + i * MIN, [{ sujet: "a", grandeur: "t", valeur: 10 }]);
  for (let i = 0; i < 30; i++) b.ecrire(H + HEURE + i * MIN, [{ sujet: "a", grandeur: "t", valeur: 20 }]);
  b.ecrire(H + 2 * HEURE, [{ sujet: "a", grandeur: "t", valeur: 99 }]);   // heure en cours : pas encore agrégée
  b.entretenir(H + 2 * HEURE + 30_000);
  b.entretenir(H + 2 * HEURE + 90_000);
  const tard = H + 40 * JOUR;                                               // au-delà des 30 j de détail
  const r = ok(b.lire("a", H, H + 3 * HEURE, 3 * HEURE, tard));
  assert.equal(r.source, "heure");
  assert.deepEqual(r.series.t, [[H, 13.33, 10, 20]]);                       // (60 × 10 + 30 × 20) / 90
  const parHeure = ok(b.lire("a", H, H + 3 * HEURE, MIN, tard));
  assert.equal(parHeure.pas, HEURE);
  assert.deepEqual(parHeure.series.t.map((p) => p[1]), [10, 20]);
});

test("DON-02 / DON-03 : purge — détail 30 j, horaire 2 ans, journal 1 an", () => {
  const b = new Base(":memory:");
  const T = H + 1000 * JOUR;
  for (const age of [800 * JOUR, 31 * JOUR, JOUR]) b.ecrire(T - age, [{ sujet: "a", grandeur: "t", valeur: age / JOUR }]);
  b.noter(ev(T - 400 * JOUR, "ancien"));
  b.noter(ev(T - JOUR, "récent"));
  b.entretenir(T);
  const detail = ok(b.lire("a", T - 30 * JOUR, T, JOUR, T));
  assert.deepEqual(detail.series.t.map((p) => p[1]), [1]);
  const horaire = ok(b.lire("a", T - 900 * JOUR, T - 30 * JOUR, JOUR, T));
  assert.deepEqual(horaire.series.t.map((p) => p[1]), [31]);
  assert.deepEqual(b.journal().map((e) => e.titre), ["récent"]);
});

test("DON-03 : journal du plus récent au plus ancien, filtres et page suivante", () => {
  const b = new Base(":memory:");
  b.noter(ev(H, "Mode Auto", { origine: "écran du coffret" }));
  b.noter(ev(H + MIN, "Garde-fou : aucune pièce à jour", { categorie: "lien", gravite: "alerte", detail: "consigne 20 °C" }));
  b.noter(ev(H + 2 * MIN, "Garde-fou levé", { categorie: "lien", gravite: "retour" }));
  const tout = b.journal();
  assert.deepEqual(tout.map((e) => e.titre), ["Garde-fou levé", "Garde-fou : aucune pièce à jour", "Mode Auto"]);
  assert.equal(tout[2].origine, "écran du coffret");
  assert.ok(!("detail" in tout[0]));
  assert.deepEqual(b.journal({ gravites: ["alerte"] }).map((e) => e.titre), ["Garde-fou : aucune pièce à jour"]);
  assert.equal(b.journal({ categories: ["lien"] }).length, 2);
  const page = b.journal({ limite: 2 });
  assert.deepEqual(b.journal({ avant: page.at(-1)!.id }).map((e) => e.titre), ["Mode Auto"]);
});

test("Lecture : période invalide ou trop de points refusées", () => {
  const b = new Base(":memory:");
  assert.ok("erreur" in b.lire("a", H, H, MIN, H));
  assert.ok("erreur" in b.lire("a", H - 30 * JOUR, H, MIN, H));
});

test("CON-03 : gaz par jour et par mois — une grandeur absente garde la valeur notée, période invalide refusée", () => {
  const b = new Base(":memory:");
  b.noterGaz("2026-12-03", { chauffage: 44 });
  b.noterGaz("2026-12-03", { ecs: 7 });
  b.noterGaz("2026-12", { chauffage: 120, ecs: 20 });
  b.noterGaz("2026-12", { chauffage: 164 });
  b.noterGaz("2025-11", { chauffage: 300, ecs: 40 });
  assert.deepEqual(b.gaz(), {
    jours: [{ jour: "2026-12-03", chauffage: 44, ecs: 7 }],
    mois: [{ mois: "2025-11", chauffage: 300, ecs: 40 }, { mois: "2026-12", chauffage: 164, ecs: 20 }],
  });
  assert.throws(() => b.noterGaz("2026-12-03'; DROP", { chauffage: 1 }));
  b.fermer();
});

test("CON-03 : jour local de la veille, juste au passage à l'heure d'été", () => {
  const avant = process.env.TZ;
  process.env.TZ = "Europe/Paris";
  try {
    assert.equal(jourLocal(new Date(2026, 2, 30, 0, 5).getTime(), -1), "2026-03-29");   // lendemain d'un jour de 23 h
    assert.equal(jourLocal(new Date(2026, 9, 26, 0, 5).getTime(), -1), "2026-10-25");   // lendemain d'un jour de 25 h
    assert.equal(jourLocal(new Date(2027, 0, 1, 9).getTime(), -1), "2026-12-31");
  } finally {
    if (avant === undefined) delete process.env.TZ; else process.env.TZ = avant;
  }
});

test("Fin de P1 : chauffe réelle d'après l'état OFV frais, puissance, pièces muettes", () => {
  let t = H;
  const m = new Magasin({ liens: { mqtt: true, pieces: "simulation", chaudiere: "mqtt", ecritureOfv: false }, persiste: { reglages: REGLAGES_DEFAUT, mode: "auto" }, horloge: () => t });
  m.majPiece({ id: "a", nom: "A", temperature: 18, consigne: 20, humidite: null, maj: H });
  const val = (g: string) => echantillonner(m.instantane(), t).find((x) => x.sujet === "chaudiere" && x.grandeur === g)?.valeur;
  assert.equal(val("chauffeReelle"), undefined);                 // jamais reçu
  assert.equal(val("muettes"), 0);
  m.majSujetOfv("chaudiere/etatChaudiere", "Chauffage"); m.majChaudiere({ etat: "Chauffage" });
  m.majSujetOfv("chaudiere/puissanceInstantaneeChauffage", "1.00"); m.majChaudiere({ puissanceChauffage: 1 });
  assert.equal(val("chauffeReelle"), 1);
  assert.equal(val("puissance"), 1);
  assert.equal(val("fumees"), undefined);                        // fumées et consigne de départ : seulement si reçues
  m.majSujetOfv("chaudiere/temperatureFumees", "51.2"); m.majChaudiere({ fumees: 51.2 });
  m.majSujetOfv("z1/temperatureConsigneDepart", "41.9"); m.majChaudiere({ consigneDepartZ1: 41.9 });
  assert.equal(val("fumees"), 51.2);
  assert.equal(val("consigneDepart"), 41.9);
  m.majSujetOfv("chaudiere/temperatureFumees", "0.00"); m.majChaudiere({ fumees: 0 });
  assert.equal(val("fumees"), undefined);                        // 0,00 publié brûleur allumé : lecture absente
  m.majSujetOfv("chaudiere/etatChaudiere", "Chauffage ECS"); m.majChaudiere({ etat: "Chauffage ECS" });
  assert.equal(val("chauffeReelle"), 0);                         // relance eau chaude : pas de chauffe de la zone
  m.majChaudiere({ etat: "Inconnu" });
  assert.equal(val("chauffeReelle"), undefined);
  m.majChaudiere({ etat: "Veille" });
  assert.equal(val("chauffeReelle"), 0);
  t = H + 16 * MIN;                                               // OFV muet depuis plus de 15 min : état périmé
  assert.equal(val("chauffeReelle"), undefined);
  assert.equal(val("puissance"), undefined);
  assert.equal(val("fumees"), undefined);
  assert.equal(val("consigneDepart"), undefined);
});

test("Fin de P1 : continuité par jour local, créneaux de 15 min, accord et série", () => {
  const b = new Base(":memory:");
  const minuit = (k: number) => { const d = new Date(2026, 11, 10); d.setDate(d.getDate() + k); return d.getTime(); };
  const maintenant = minuit(0) + 10 * HEURE + 7 * MIN;           // 10 h 07, jour J
  const minute = (ts: number, dem: number, reel: number | null, mu = 0) => b.ecrire(ts, [
    { sujet: "chaudiere", grandeur: "chauffe", valeur: dem }, { sujet: "chaudiere", grandeur: "muettes", valeur: mu },
    ...(reel === null ? [] : [{ sujet: "chaudiere", grandeur: "chauffeReelle", valeur: reel }])]);
  // J-3 et J-2 complets (une minute par créneau suffit), J-1 avec un créneau à pièce muette, J jusqu'à 10 h 07
  for (const k of [-3, -2, -1]) for (let c = 0; c < 96; c++) minute(minuit(k) + c * 15 * MIN, c % 4 ? 1 : 0, 1, k === -1 && c === 40 ? 1 : 0);
  for (let ts = minuit(0); ts < maintenant; ts += MIN) minute(ts, 1, ts < minuit(0) + HEURE ? 0 : 1);
  const r = b.continuite(maintenant, 5);
  assert.deepEqual(r.jours.map((j) => j.jour), [-4, -3, -2, -1, 0].map((k) => jourLocal(minuit(k))));
  const [j4, j3, j2, j1, j0] = r.jours;
  assert.deepEqual([j4.creneaux, j4.complets, j4.accord], [96, 0, null]);
  assert.deepEqual([j3.complets, j3.accord, j2.complets], [96, 0.75, 96]);
  assert.deepEqual([j1.creneaux, j1.complets], [96, 95]);
  assert.deepEqual([j0.creneaux, j0.complets, j0.enCours], [40, 40, true]);   // 10 h 00 → 10 h 15 pas encore écoulé
  assert.equal(Math.round(j0.accord! * 1000) / 1000, Math.round((547 / 607) * 1000) / 1000);
  assert.equal(r.serie, 0);                                       // hier a un trou
  assert.equal(b.continuite(minuit(-1) + 5 * MIN, 5).serie, 2);   // vu depuis J-1 au matin : J-3 et J-2
  b.fermer();
});
