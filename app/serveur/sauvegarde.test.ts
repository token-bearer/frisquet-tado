import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Base } from "./base.ts";
import { Sauvegarde } from "./sauvegarde.ts";

function banc() {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), "frisquet-"));
  const donnees = path.join(racine, "donnees"), matter = path.join(racine, "matter-data");
  fs.mkdirSync(donnees);
  fs.mkdirSync(path.join(matter, "frisquet-controleur"), { recursive: true });
  const ecrire = (reglage: number, cle: string, mesure: number) => {
    fs.writeFileSync(path.join(donnees, "reglages.json"), JSON.stringify({ reglages: { horsGel: reglage }, mode: "auto" }));
    fs.writeFileSync(path.join(donnees, "acces.json"), JSON.stringify({ code: null, sessions: [] }));
    fs.writeFileSync(path.join(matter, "frisquet-controleur", "cle.json"), JSON.stringify({ cle }));
    const b = new Base(path.join(donnees, "frisquet.db"));
    b.ecrire(1_000_000_000, [{ sujet: "a", grandeur: "t", valeur: mesure }]);
    return b;
  };
  return { racine, donnees, matter, ecrire, fin: () => fs.rmSync(racine, { recursive: true, force: true }) };
}
const lire = (f: string) => JSON.parse(fs.readFileSync(f, "utf8"));
const mesure = (donnees: string) => {
  const b = new Base(path.join(donnees, "frisquet.db"));
  const v = b.lire("a", 1_000_000_000 - 60_000, 1_000_000_000 + 60_000, 60_000, 1_000_000_000);
  b.fermer();
  return "erreur" in v ? null : v.series.t?.[0]?.[1];
};

test("EXP-06 / 06c : export, vérification, import complet puis retour arrière", async () => {
  const b = banc();
  let base = b.ecrire(8, "A", 19.5);
  const s = new Sauvegarde({ donnees: b.donnees, matter: b.matter, version: "0.1.0", copierBase: (f) => base.copier(f) });
  const { fichier, nom } = await s.exporter(true, 5);
  assert.match(nom, /^frisquet-\d{4}-\d{2}-\d{2}\.tar\.gz$/);
  const archive = fs.readFileSync(fichier);
  assert.ok(s.etat().dernierExport);

  // l'état change après l'export
  base.fermer();
  base = b.ecrire(10, "B", 21);
  const r = await s.preparer(archive, nom);
  assert.ok("jeton" in r, JSON.stringify(r));
  assert.deepEqual(r.contenu, ["réglages", "code d'accès", "5 tado (clés Matter)", "historique et journal"]);
  base.fermer();

  s.appliquer(r.jeton);
  assert.equal(lire(path.join(b.donnees, "reglages.json")).reglages.horsGel, 8);
  assert.equal(lire(path.join(b.matter, "frisquet-controleur", "cle.json")).cle, "A");
  assert.equal(mesure(b.donnees), 19.5);
  assert.ok(s.etat().precedent);

  s.revenir();
  assert.equal(lire(path.join(b.donnees, "reglages.json")).reglages.horsGel, 10);
  assert.equal(lire(path.join(b.matter, "frisquet-controleur", "cle.json")).cle, "B");
  assert.equal(mesure(b.donnees), 21);
  assert.equal(s.etat().precedent, null);
  b.fin();
});

test("EXP-06c : archive sans historique, légère et sans base", async () => {
  const b = banc();
  const base = b.ecrire(8, "A", 19.5);
  const s = new Sauvegarde({ donnees: b.donnees, matter: b.matter, version: "0.1.0", copierBase: (f) => base.copier(f) });
  const { fichier, nom } = await s.exporter(false, 5);
  assert.match(nom, /sans-historique/);
  const liste = execFileSync("tar", ["-tzf", fichier], { encoding: "utf8" });
  assert.ok(!liste.includes("frisquet.db") && liste.includes("matter/"));
  const r = await s.preparer(fs.readFileSync(fichier), nom);
  assert.ok("contenu" in r && !r.contenu.includes("historique et journal"));
  base.fermer();
  b.fin();
});

test("EXP-06c : archives refusées (pas un tar.gz, autre format, version future, lien)", async () => {
  const b = banc();
  const s = new Sauvegarde({ donnees: b.donnees, matter: b.matter, version: "0.1.0", copierBase: () => {} });
  assert.ok("erreur" in await s.preparer(Buffer.from("pas une archive"), "x"));
  const faire = (manifeste: object, lien = false) => {
    const d = fs.mkdtempSync(path.join(b.racine, "a-")), f = `${d}.tar.gz`;
    fs.writeFileSync(path.join(d, "manifeste.json"), JSON.stringify(manifeste));
    fs.writeFileSync(path.join(d, "reglages.json"), "{}");
    if (lien) fs.symlinkSync("/etc/passwd", path.join(d, "lien"));
    execFileSync("tar", ["-czf", f, "-C", d, "."]);
    return fs.readFileSync(f);
  };
  assert.match((await s.preparer(faire({ format: "autre", version: 1 }), "x") as { erreur: string }).erreur, /pas une sauvegarde/);
  assert.match((await s.preparer(faire({ format: "frisquet-sauvegarde", version: 9 }), "x") as { erreur: string }).erreur, /plus récent/);
  assert.match((await s.preparer(faire({ format: "frisquet-sauvegarde", version: 1, pieces: 0 }, true), "x") as { erreur: string }).erreur, /refusé/);
  assert.equal(s.jetonValide("inconnu"), false);
  b.fin();
});
