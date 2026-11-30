import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Magasin, type Evenement } from "./magasin.ts";
import { REGLAGES_DEFAUT, appliquerReglages, charger, enregistrer, modeAuDemarrage, type Persiste } from "./reglages.ts";
import type { Piece } from "../commun/types.ts";

const MIN = 60_000;
function banc(persiste: Partial<Persiste> = {}) {
  let maintenant = 1_000_000_000;
  const sauves: Persiste[] = [], journal: Evenement[] = [];
  const m = new Magasin({
    liens: { mqtt: false, pieces: "simulation", chaudiere: "simulation", ecritureOfv: false },
    persiste: { reglages: REGLAGES_DEFAUT, mode: "auto", ...persiste },
    enregistrer: (p) => sauves.push(structuredClone(p)),
    horloge: () => maintenant,
  });
  m.on("journal", (e: Evenement) => journal.push(e));
  const piece = (id: string, t: number, c = 20): Piece => ({ id, nom: id, temperature: t, consigne: c, humidite: 50, maj: maintenant });
  return { m, sauves, journal, piece, avancer: (ms: number) => (maintenant += ms) };
}

test("MOD-04 : le boost revient au mode précédent à la fin du délai réglé", () => {
  const { m, avancer, journal } = banc({ mode: "horsgel" });
  m.modifierReglages({ boostMin: 15 });
  m.choisirMode("boost", "écran du coffret");
  assert.equal(m.instantane().mode, "boost");
  avancer(14 * MIN); m.recalculer();
  assert.equal(m.instantane().mode, "boost");
  avancer(2 * MIN); m.recalculer();
  assert.equal(m.instantane().mode, "horsgel");
  assert.equal(journal.at(-1)?.titre, "Boost terminé");
});

test("MOD-04 : boost arrêté à la main, relancer un boost garde le mode d'avant", () => {
  const { m } = banc();
  m.choisirMode("boost"); m.choisirMode("boost");
  m.arreterBoost();
  assert.equal(m.instantane().mode, "auto");
});

test("MOD-07 : le mode est persisté, le boost repart en Auto au démarrage", () => {
  const { m, sauves } = banc();
  m.choisirMode("arret");
  assert.equal(sauves.at(-1)?.mode, "arret");
  m.choisirMode("boost");
  assert.equal(sauves.at(-1)?.mode, "boost");
  assert.equal(modeAuDemarrage("boost"), "auto");
  assert.equal(modeAuDemarrage("horsgel"), "horsgel");
  assert.equal(modeAuDemarrage("confort"), "auto");
});

test("REG-02b : exclusion persistée, notée au journal, pièce toujours affichée", () => {
  const { m, sauves, journal, piece } = banc();
  m.majPiece(piece("couloir", 15)); m.majPiece(piece("ch1", 19.5));
  m.exclure("couloir", true, "réseau · 192.168.1.23");
  const e = m.instantane();
  assert.equal(e.virtuelle.cible, "ch1");
  assert.deepEqual(sauves.at(-1)?.reglages.exclues, ["couloir"]);
  assert.equal(e.pieces.find((p) => p.id === "couloir")?.exclue, true);
  assert.equal(journal.at(-1)?.titre, "couloir exclue du calcul");
  assert.equal(journal.at(-1)?.origine, "réseau · 192.168.1.23");
});

test("GF-01 / GF-02 : pièce muette puis garde-fou, signalés une fois, puis retour", () => {
  const { m, journal, piece, avancer } = banc();
  m.majPiece(piece("a", 19));
  avancer(31 * MIN); m.recalculer(); m.recalculer();
  const titres = journal.map((e) => e.titre);
  assert.deepEqual(titres.filter((t) => t === "a muette").length, 1);
  assert.deepEqual(titres.filter((t) => t.startsWith("Garde-fou :")).length, 1);
  assert.equal(m.instantane().virtuelle.consigne, 20);
  m.majPiece(piece("a", 19.2));
  assert.ok(journal.some((e) => e.titre === "Garde-fou levé"));
  assert.ok(journal.some((e) => e.titre === "a de nouveau à jour"));
});

test("GF-03 : valeur aberrante ignorée et notée", () => {
  const { m, journal, piece } = banc();
  m.majPiece(piece("a", 19));
  m.majPiece(piece("a", 55));
  assert.equal(m.instantane().pieces[0].temperature, 19);
  assert.equal(journal.at(-1)?.categorie, "valeur");
});

test("Réglages : bornes, pas et clés inconnues refusés", () => {
  assert.ok("erreur" in appliquerReglages(REGLAGES_DEFAUT, { horsGel: 3 }));
  assert.ok("erreur" in appliquerReglages(REGLAGES_DEFAUT, { boostMin: 20 }));
  assert.ok("erreur" in appliquerReglages(REGLAGES_DEFAUT, { inconnu: 1 }));
  const ok = appliquerReglages(REGLAGES_DEFAUT, { consigneRepli: 19.5, exclues: ["a", "a"] });
  assert.ok("reglages" in ok && ok.reglages.consigneRepli === 19.5 && ok.reglages.exclues.length === 1);
});

test("DON-04 : fichier relu, valeurs hors bornes remplacées, fichier abîmé toléré", () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "frisquet-"));
  const f = path.join(dossier, "reglages.json");
  assert.equal(charger(f).mode, "auto");   // absent
  enregistrer(f, { reglages: { ...REGLAGES_DEFAUT, horsGel: 8 }, mode: "horsgel" });
  assert.deepEqual([charger(f).reglages.horsGel, charger(f).mode], [8, "horsgel"]);
  fs.writeFileSync(f, JSON.stringify({ reglages: { horsGel: 99, muetteMin: 45 }, mode: "boost" }));
  const r = charger(f);
  assert.deepEqual([r.reglages.horsGel, r.reglages.muetteMin, r.mode], [7, 45, "auto"]);
  assert.ok(r.anomalie);
  fs.writeFileSync(f, "{ tronqué");
  assert.ok(charger(f).anomalie);
  fs.rmSync(dossier, { recursive: true });
});

test("GF-01 / GF-02 au démarrage : pièce connue jamais reçue, ni alerte ni retour avant le délai", () => {
  const { m, journal, avancer } = banc();
  m.majPiece({ id: "p1", nom: "Bureau", temperature: 19.9, consigne: 20, humidite: null, maj: null });
  avancer(MIN); m.recalculer();
  assert.equal(journal.length, 0);
  avancer(30 * MIN); m.recalculer();
  assert.deepEqual(journal.map((e) => e.titre), ["Bureau muette", "Garde-fou : aucune pièce à jour"]);
});

test("GF-02 : pièce jamais reçue puis connectée → pas de « de nouveau à jour »", () => {
  const { m, journal, piece } = banc();
  m.majPiece({ ...piece("p1", 19), maj: null });
  m.majPiece(piece("p1", 19.2));
  assert.equal(journal.length, 0);
});
