// Sauvegarde manuelle (EXP-06, EXP-06b, EXP-06c, CFG-07) : archive .tar.gz avec un manifeste, les réglages, le code
// d'accès haché, la base SQLite (copie cohérente, sauf « sans historique ») et le dossier Matter (clés du fabric).
// Import : vérification (format, version, contenu, intégrité de la base), puis remplacement complet après arrêt propre ;
// l'état d'avant est gardé dans donnees/avant-import/ jusqu'au prochain import (retour arrière).
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";

const tar = promisify(execFile);
export const FORMAT = "frisquet-sauvegarde", VERSION = 1;
const FICHIERS = ["reglages.json", "acces.json"] as const;
const BASE = "frisquet.db";

export interface Manifeste { format: string; version: number; app: string; date: number; historique: boolean; pieces: number }
export interface Resume { jeton: string; nom: string; taille: number; manifeste: Manifeste; contenu: string[] }

export interface OptionsSauvegarde {
  donnees: string;                 // dossier des données (réglages, base, acces.json)
  matter: string;                  // dossier du contrôleur Matter
  version: string;
  copierBase: (fichier: string) => void;
  horloge?: () => number;
}

// Arborescence extraite : fichiers et dossiers ordinaires seulement (aucun lien), sans sortir du dossier.
function verifierArbre(racine: string) {
  for (const e of fs.readdirSync(racine, { recursive: true, withFileTypes: true })) {
    const complet = path.join(e.parentPath, e.name);
    if (!path.resolve(complet).startsWith(path.resolve(racine) + path.sep)) throw new Error("chemin hors de l'archive");
    if (!e.isFile() && !e.isDirectory()) throw new Error(`élément refusé dans l'archive : ${e.name}`);
  }
}

export class Sauvegarde {
  private readonly o: Required<OptionsSauvegarde>;
  private readonly imports = new Map<string, { dossier: string; expire: number }>();

  constructor(o: OptionsSauvegarde) {
    this.o = { horloge: Date.now, ...o };
  }

  private get avant() { return path.join(this.o.donnees, "avant-import"); }
  private get travail() { return path.join(this.o.donnees, "travail"); }
  private get journalFichier() { return path.join(this.o.donnees, "sauvegarde.json"); }

  etat(): { dernierExport: number | null; precedent: number | null } {
    let dernierExport: number | null = null, precedent: number | null = null;
    try { dernierExport = JSON.parse(fs.readFileSync(this.journalFichier, "utf8")).dernierExport ?? null; } catch { /* jamais */ }
    try { precedent = JSON.parse(fs.readFileSync(path.join(this.avant, "manifeste.json"), "utf8")).date ?? null; } catch { /* aucun */ }
    return { dernierExport, precedent };
  }

  // Construit l'archive dans donnees/travail ; l'appelant l'envoie puis la supprime.
  async exporter(historique: boolean, pieces: number): Promise<{ fichier: string; nom: string }> {
    const maintenant = this.o.horloge(), id = crypto.randomBytes(6).toString("hex");
    const prep = path.join(this.travail, `export-${id}`);
    fs.mkdirSync(prep, { recursive: true, mode: 0o700 });
    try {
      const m: Manifeste = { format: FORMAT, version: VERSION, app: this.o.version, date: maintenant, historique, pieces };
      fs.writeFileSync(path.join(prep, "manifeste.json"), JSON.stringify(m, null, 2) + "\n");
      for (const f of FICHIERS) {
        const src = path.join(this.o.donnees, f);
        if (fs.existsSync(src)) fs.copyFileSync(src, path.join(prep, f));
      }
      if (historique) this.o.copierBase(path.join(prep, BASE));
      if (fs.existsSync(this.o.matter)) fs.cpSync(this.o.matter, path.join(prep, "matter"), { recursive: true });
      const nom = `frisquet-${new Date(maintenant).toISOString().slice(0, 10)}${historique ? "" : "-sans-historique"}.tar.gz`;
      const fichier = path.join(this.travail, `${id}.tar.gz`);
      await tar("tar", ["-czf", fichier, "-C", prep, "."]);
      fs.chmodSync(fichier, 0o600);
      fs.writeFileSync(this.journalFichier, JSON.stringify({ dernierExport: maintenant }) + "\n");
      return { fichier, nom };
    } finally {
      fs.rmSync(prep, { recursive: true, force: true });
    }
  }

  // Vérifie une archive reçue (EXP-06c) ; renvoie un jeton valable 15 min pour l'appliquer.
  async preparer(archive: Buffer, nom: string): Promise<Resume | { erreur: string }> {
    const jeton = crypto.randomBytes(16).toString("hex");
    const dossier = path.join(this.travail, `import-${jeton}`), fichier = path.join(this.travail, `import-${jeton}.tar.gz`);
    fs.mkdirSync(dossier, { recursive: true, mode: 0o700 });
    const echec = (erreur: string) => { fs.rmSync(dossier, { recursive: true, force: true }); return { erreur }; };
    try {
      fs.writeFileSync(fichier, archive, { mode: 0o600 });
      await tar("tar", ["-xzf", fichier, "-C", dossier]);
    } catch {
      return echec("archive illisible (tar.gz attendu)");
    } finally {
      fs.rmSync(fichier, { force: true });
    }
    try {
      verifierArbre(dossier);
      const m = JSON.parse(fs.readFileSync(path.join(dossier, "manifeste.json"), "utf8")) as Manifeste;
      if (m.format !== FORMAT) return echec("ce n'est pas une sauvegarde de la passerelle");
      if (m.version > VERSION) return echec(`format v${m.version} plus récent que cette app (v${VERSION})`);
      JSON.parse(fs.readFileSync(path.join(dossier, "reglages.json"), "utf8"));
      const contenu = ["réglages"];
      if (fs.existsSync(path.join(dossier, "acces.json"))) { JSON.parse(fs.readFileSync(path.join(dossier, "acces.json"), "utf8")); contenu.push("code d'accès"); }
      if (fs.existsSync(path.join(dossier, "matter"))) contenu.push(`${m.pieces} tado (clés Matter)`);
      const base = path.join(dossier, BASE);
      if (fs.existsSync(base)) {
        const db = new DatabaseSync(base, { readOnly: true });
        const r = db.prepare("PRAGMA integrity_check").get() as Record<string, string>;
        db.close();
        if (Object.values(r)[0] !== "ok") return echec("base de l'archive abîmée");
        contenu.push("historique et journal");
      }
      this.imports.set(jeton, { dossier, expire: this.o.horloge() + 15 * 60_000 });
      return { jeton, nom, taille: archive.length, manifeste: m, contenu };
    } catch (e) {
      return echec(`archive refusée : ${(e as Error).message}`);
    }
  }

  jetonValide(jeton: string) {
    const i = this.imports.get(jeton);
    return !!i && i.expire > this.o.horloge();
  }

  // Remplace l'état courant par celui du dossier donné ; l'état courant part dans `garde` (sauf si null).
  private remplacer(source: string, garde: string | null) {
    const { donnees, matter } = this.o;
    if (garde) {
      fs.rmSync(garde, { recursive: true, force: true });
      fs.mkdirSync(garde, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(garde, "manifeste.json"), JSON.stringify({ date: this.o.horloge() }) + "\n");
      for (const f of [...FICHIERS, BASE]) if (fs.existsSync(path.join(donnees, f))) fs.copyFileSync(path.join(donnees, f), path.join(garde, f));
      if (fs.existsSync(matter)) fs.cpSync(matter, path.join(garde, "matter"), { recursive: true });
    }
    for (const f of [...FICHIERS, BASE]) {
      fs.rmSync(path.join(donnees, f), { force: true });
      for (const s of ["-wal", "-shm"]) fs.rmSync(path.join(donnees, f + s), { force: true });
      if (fs.existsSync(path.join(source, f))) fs.copyFileSync(path.join(source, f), path.join(donnees, f));
    }
    if (fs.existsSync(path.join(source, "matter"))) {
      fs.rmSync(matter, { recursive: true, force: true });
      fs.cpSync(path.join(source, "matter"), matter, { recursive: true });
    }
  }

  // À appeler app arrêtée (base et contrôleur Matter fermés).
  appliquer(jeton: string) {
    const i = this.imports.get(jeton);
    if (!i) throw new Error("import inconnu ou expiré");
    this.remplacer(i.dossier, this.avant);
    fs.rmSync(i.dossier, { recursive: true, force: true });
    this.imports.delete(jeton);
  }

  // Retour à l'état d'avant l'import (app arrêtée).
  revenir() {
    if (!fs.existsSync(path.join(this.avant, "manifeste.json"))) throw new Error("aucun état d'avant import");
    this.remplacer(this.avant, null);
    fs.rmSync(this.avant, { recursive: true, force: true });
  }
}
