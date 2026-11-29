import { test } from "node:test";
import assert from "node:assert/strict";
import { calculerPieceVirtuelle } from "./piece-virtuelle.ts";
import type { Piece } from "../commun/types.ts";

const T = 1_000_000;
const p = (id: string, temperature: number | null, consigne: number | null, maj: number | null = T): Piece =>
  ({ id, nom: id, temperature, consigne, humidite: null, maj });
const o = { consigne: 20, maintenant: T, gardeFouMs: 30 * 60_000 };

test("la pièce la plus en déficit pilote l'ambiance", () => {
  const v = calculerPieceVirtuelle([p("bureau", 19.9, 20), p("couloir", 19.3, 19), p("ch1", 18.3, 20)], o);
  assert.equal(v.pilote, "ch1");
  assert.equal(v.deficit, 1.7);
  assert.equal(v.ambiance, 18.3);
  assert.equal(v.gardeFou, false);
});

test("toutes les pièces au-dessus de leur consigne → ambiance au-dessus de la consigne", () => {
  const v = calculerPieceVirtuelle([p("a", 21, 20), p("b", 20.5, 20)], o);
  assert.equal(v.pilote, "b");
  assert.equal(v.ambiance, 20.5);
});

test("déficit borné", () => {
  assert.equal(calculerPieceVirtuelle([p("a", 10, 20)], o).ambiance, 15);
  assert.equal(calculerPieceVirtuelle([p("a", 28, 20)], o).ambiance, 23);
});

test("pièces muettes ignorées, garde-fou si plus aucune", () => {
  const vieux = T - 31 * 60_000;
  const v = calculerPieceVirtuelle([p("a", 15, 20, vieux), p("b", 19.5, 20)], o);
  assert.equal(v.pilote, "b");
  assert.equal(v.piecesFraiches, 1);
  const g = calculerPieceVirtuelle([p("a", 15, 20, vieux), p("c", null, 20)], o);
  assert.deepEqual([g.gardeFou, g.ambiance, g.pilote], [true, 20, null]);
});
