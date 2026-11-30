import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Acces, ATTENTE_MS, DUREE_SESSION, ecrireCookie, lireCookie } from "./acces.ts";

function banc() {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "frisquet-"));
  const fichier = path.join(dossier, "acces.json");
  let maintenant = 1_000_000_000;
  const journal: string[] = [];
  const creer = () => new Acces(fichier, (_g, titre) => journal.push(titre), () => maintenant);
  return { fichier, creer, journal, avancer: (ms: number) => (maintenant += ms), fin: () => fs.rmSync(dossier, { recursive: true }) };
}

test("IHM-07 : sans code défini, aucun essai ne passe", () => {
  const b = banc(), a = b.creer();
  assert.equal(a.etat().codeDefini, false);
  assert.ok("erreur" in a.essayer("1234"));
  b.fin();
});

test("IHM-08 : code haché (jamais en clair), jeton valide 90 jours, relu après redémarrage", () => {
  const b = banc(), a = b.creer();
  assert.ok("erreur" in a.changer("12a4"));
  a.changer("482915");
  const brut = fs.readFileSync(b.fichier, "utf8");
  assert.ok(!brut.includes("482915"));
  assert.equal((fs.statSync(b.fichier).mode & 0o777).toString(8), "600");
  const r = a.essayer("482915");
  assert.ok("jeton" in r);
  assert.ok(!brut.includes(r.jeton) && !fs.readFileSync(b.fichier, "utf8").includes(r.jeton));
  const relu = b.creer();
  assert.ok(relu.jetonValide(r.jeton));
  assert.equal(relu.etat().longueur, 6);
  b.avancer(DUREE_SESSION + 1);
  assert.equal(relu.jetonValide(r.jeton), false);
  assert.equal(relu.jetonValide("inconnu"), false);
  b.fin();
});

test("IHM-09 : 5 codes faux → attente d'1 min, essais notés, puis le bon code repasse", () => {
  const b = banc(), a = b.creer();
  a.changer("1234");
  for (let i = 1; i <= 4; i++) assert.deepEqual(a.essayer("0000"), { erreur: "code incorrect", restants: 5 - i });
  assert.deepEqual(a.essayer("0000"), { erreur: "trop d'essais", attente: 60 });
  const pendant = a.essayer("1234");
  assert.ok("attente" in pendant);
  b.avancer(ATTENTE_MS);
  assert.ok("jeton" in a.essayer("1234"));
  assert.equal(b.journal.filter((t) => t.startsWith("Code faux")).length, 5);
  b.fin();
});

test("IHM-08 : changer le code oublie les appareils mémorisés", () => {
  const b = banc(), a = b.creer();
  a.changer("1234");
  const r = a.essayer("1234");
  assert.ok("jeton" in r);
  a.changer("9876");
  assert.equal(a.jetonValide(r.jeton), false);
  assert.ok("erreur" in a.essayer("1234"));
  b.fin();
});

test("Cookie : HttpOnly, SameSite=Strict, 90 jours, relu parmi d'autres", () => {
  const c = ecrireCookie("abc");
  assert.match(c, /HttpOnly/);
  assert.match(c, /SameSite=Strict/);
  assert.match(c, /Max-Age=7776000/);
  assert.equal(lireCookie("x=1; frisquet_acces=abc; y=2"), "abc");
  assert.equal(lireCookie(undefined), undefined);
});
