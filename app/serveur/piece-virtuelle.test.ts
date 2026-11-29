import { test } from "node:test";
import assert from "node:assert/strict";
import { calculerPieceVirtuelle, filtrerMesure } from "./piece-virtuelle.ts";
import { REGLAGES_DEFAUT } from "./reglages.ts";
import type { Mode, Piece, Reglages } from "../commun/types.ts";

const T = 1_000_000_000;
const MIN = 60_000;
const p = (id: string, temperature: number | null, consigne: number | null, maj: number | null = T): Piece =>
  ({ id, nom: id, temperature, consigne, humidite: null, maj });
const calc = (pieces: Piece[], mode: Mode = "auto", r: Partial<Reglages> = {}) =>
  calculerPieceVirtuelle(pieces, { mode, reglages: { ...REGLAGES_DEFAUT, ...r }, maintenant: T });

// ---- Auto (REG-02 à 05)
test("REG-02/04 : la pièce la plus en retard est la cible, sa consigne tado est envoyée", () => {
  const v = calc([p("bureau", 19.9, 20), p("couloir", 18.6, 19), p("ch1", 17.5, 19.5)]);
  assert.equal(v.cible, "ch1");
  assert.equal(v.consigne, 19.5);
  assert.equal(v.deficit, 2);
  assert.equal(v.ambiance, 17.5);
  assert.equal(v.gardeFou, false);
});

test("REG-04 : la consigne suit le programme tado de la cible (réduit la nuit)", () => {
  assert.equal(calc([p("a", 16.8, 17), p("b", 17.5, 17)]).consigne, 17);
});

test("REG-03 : toutes les pièces au-dessus de leur consigne → ambiance au-dessus de la consigne", () => {
  const v = calc([p("a", 21, 20), p("b", 20.5, 20)]);
  assert.equal(v.cible, "b");
  assert.equal(v.ambiance, 20.5);
});

test("REG-03 : retard borné par les réglages, arrondi au dixième", () => {
  assert.equal(calc([p("a", 10, 20)]).ambiance, 15);
  assert.equal(calc([p("a", 28, 20)]).ambiance, 23);
  assert.equal(calc([p("a", 10, 20)], "auto", { deficitMax: 2 }).ambiance, 18);
  assert.equal(calc([p("a", 18.66, 20)]).ambiance, 18.7);
});

test("REG-02b : une pièce exclue n'est jamais cible", () => {
  const v = calc([p("couloir", 15, 19), p("ch1", 19.5, 20)], "auto", { exclues: ["couloir"] });
  assert.equal(v.cible, "ch1");
  assert.equal(v.piecesRetenues, 1);
});

test("REG-05 : pièce muette ignorée selon le délai réglé", () => {
  const vieille = T - 40 * MIN;
  assert.equal(calc([p("a", 15, 20, vieille), p("b", 19.5, 20)]).cible, "b");
  assert.equal(calc([p("a", 15, 20, vieille), p("b", 19.5, 20)], "auto", { muetteMin: 45 }).cible, "a");
});

// ---- Garde-fou (GF-01)
test("GF-01 : plus aucune pièce retenue → consigne de repli, ambiance = consigne", () => {
  const g = calc([p("a", 15, 20, T - 31 * MIN), p("c", null, 20)], "auto", { consigneRepli: 19 });
  assert.deepEqual([g.gardeFou, g.consigne, g.ambiance, g.cible], [true, 19, 19, null]);
});

test("GF-01 : toutes les pièces exclues → garde-fou", () => {
  assert.equal(calc([p("a", 18, 20)], "auto", { exclues: ["a"] }).gardeFou, true);
});

// ---- Modes (MOD-02 à 04)
test("MOD-02 : hors gel = consigne hors gel, ambiance de la pièce la plus froide", () => {
  const v = calc([p("a", 8.5, 20), p("b", 6.2, 20)], "horsgel");
  assert.deepEqual([v.consigne, v.ambiance, v.cible], [7, 6.2, "b"]);
  const chaud = calc([p("a", 19, 20)], "horsgel");
  assert.equal(chaud.ambiance, 10);   // retard borné à −3 : pas de demande de chauffe
  assert.equal(calc([], "horsgel").ambiance, 7);
});

test("MOD-03 : arrêt = ambiance au-dessus de la consigne, jamais de demande", () => {
  const v = calc([p("a", 12, 20)], "arret");
  assert.equal(v.consigne, 20);
  assert.equal(v.ambiance, 23);
  assert.ok(v.deficit < 0);
});

test("MOD-04 : boost = retard maximal sur la consigne de la cible, ou de repli sans pièce", () => {
  const v = calc([p("a", 21, 20.5)], "boost");
  assert.deepEqual([v.consigne, v.ambiance, v.deficit, v.cible], [20.5, 15.5, 5, "a"]);
  const g = calc([], "boost");
  assert.deepEqual([g.consigne, g.ambiance], [20, 15]);
});

// ---- Valeurs aberrantes (GF-03)
test("GF-03 : température hors [0 ; 40] ignorée, consigne acceptée", () => {
  const avant = p("a", 19, 20, T - 5 * MIN);
  const r = filtrerMesure(avant, { ...p("a", 85, 21, T) });
  assert.ok(r.rejet);
  assert.deepEqual([r.piece.temperature, r.piece.consigne, r.piece.maj], [19, 21, T - 5 * MIN]);
});

test("GF-03 : saut de plus de 5 °C en moins d'1 min ignoré, accepté au-delà", () => {
  const avant = p("a", 19, 20, T - 30_000);
  assert.ok(filtrerMesure(avant, p("a", 25.5, 20, T)).rejet);
  assert.equal(filtrerMesure(avant, p("a", 23.9, 20, T)).rejet, undefined);
  assert.equal(filtrerMesure(p("a", 19, 20, T - 2 * MIN), p("a", 25.5, 20, T)).rejet, undefined);
});
