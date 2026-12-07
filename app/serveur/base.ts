// Base SQLite (node:sqlite) à côté des réglages : historique (DON-01, DON-02) et journal (DON-03).
// Écritures limitées (DON-06) : un lot par minute pour les mesures, WAL + synchronous NORMAL.
// Format « long » (sujet, grandeur, ts, valeur) : de nouvelles grandeurs (gaz, pression en P2) sans migration.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Categorie, ConsoGaz, Continuite, Etat, Evenement, Gaz, Gravite, Historique, Point } from "../commun/types.ts";

export const MIN = 60_000, HEURE = 3_600_000, JOUR = 86_400_000;
export const RETENTION = { minute: 30 * JOUR, heure: 730 * JOUR, journal: 365 * JOUR };
const SEAUX_MAX = 2_000;          // points par grandeur et par requête
const OFV_PERIME = 15 * MIN;      // état chaudière sans nouvelle depuis plus longtemps : inconnu
const CRENEAU = 15 * MIN;         // continuité (fin de P1) : créneaux de 15 min

export interface Ligne { sujet: string; grandeur: string; valeur: number }

// Jour civil local (« AAAA-MM-JJ ») décalé de `jours` : calcul sur le calendrier, juste aux changements d'heure.
export function jourLocal(ts: number, jours = 0) {
  const d = new Date(ts);
  d.setDate(d.getDate() + jours);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Ce qu'on garde chaque minute de l'état courant. Pièce muette → pas de point (trou dans la courbe).
// `maintenant` : heure de l'échantillon (l'heure de l'état ne bouge qu'à chaque changement).
export function echantillonner(e: Etat, maintenant = e.heure): Ligne[] {
  const l: Ligne[] = [];
  const add = (sujet: string, grandeur: string, v: number | null | undefined) => {
    if (typeof v === "number" && Number.isFinite(v)) l.push({ sujet, grandeur, valeur: v });
  };
  for (const p of e.pieces) {
    if (p.muette) continue;
    add(p.id, "temperature", p.temperature);
    add(p.id, "consigne", p.consigne);
    add(p.id, "humidite", p.humidite);
  }
  const v = e.virtuelle, c = e.chaudiere;
  add("chaudiere", "ambiance", v.ambiance);              // calculée (P1), envoyée (P2)
  add("chaudiere", "consigne", v.consigne);
  add("chaudiere", "chauffe", v.deficit > 0 ? 1 : 0);    // demande de chauffe : la moyenne donne la part du temps
  add("chaudiere", "ambianceZ1", c.ambianceZ1);          // vue par la chaudière (OFV)
  add("chaudiere", "consigneZ1", c.consigneZ1);
  add("chaudiere", "ecs", c.temperatureECS);
  add("chaudiere", "cdc", c.temperatureCDC);
  add("chaudiere", "depart", c.departZ1);                  // Connect (CON-03)
  add("chaudiere", "pression", c.pression);
  add("chaudiere", "exterieur", c.temperatureExterieure);   // sonde de la chaudière, si OFV la publie
  // Chauffe réelle (critère de fin de P1) : état publié par OFV à chaque lecture Connect (~3 min). « Chauffage » (ou
  // « Fonctionnement » sans Connect) = zone en chauffe ; « Chauffage ECS » (relance eau chaude) et « Veille » = 0 ;
  // état inconnu ou périmé (> 15 min sans nouvelle) → pas de point, donc un trou.
  const frais = (sujet: string) => {
    const s = e.ofv.find((o) => o.sujet === sujet);
    return !!s && s.maj !== null && maintenant - s.maj <= OFV_PERIME;
  };
  if (frais("chaudiere/etatChaudiere") && c.etat !== null && c.etat !== "Inconnu")
    add("chaudiere", "chauffeReelle", c.etat === "Chauffage" || c.etat === "Fonctionnement" ? 1 : 0);
  if (frais("chaudiere/puissanceInstantaneeChauffage")) add("chaudiere", "puissance", c.puissanceChauffage);   // kW
  // Condensation : fumées sous ~55 °C = la chaudière condense ; consigne de départ = ce que la régulation demande.
  // OFV publie parfois 0,00 brûleur allumé (lecture absente, hypothèse) : écarté, des fumées à 0 °C n'existent pas ici.
  if (frais("chaudiere/temperatureFumees") && c.fumees !== null && c.fumees > 0) add("chaudiere", "fumees", c.fumees);
  if (frais("z1/temperatureConsigneDepart")) add("chaudiere", "consigneDepart", c.consigneDepartZ1);
  // Pièces retenues muettes (REG-05) : 0 = toutes à jour ; sans pièce retenue, pas de point.
  const retenues = e.pieces.filter((p) => !p.exclue);
  if (retenues.length) add("chaudiere", "muettes", retenues.filter((p) => p.muette).length);
  const m = e.meteo;                                         // Open-Meteo, tant qu'elle n'est pas périmée (EXT-02)
  if (m.maj !== null && maintenant - m.maj <= HEURE) add("meteo", "exterieur", m.temperature);
  return l;
}

export class Base {
  private db: DatabaseSync;

  constructor(fichier: string) {
    if (fichier !== ":memory:") fs.mkdirSync(path.dirname(fichier), { recursive: true });
    this.db = new DatabaseSync(fichier);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS minute (
        sujet TEXT NOT NULL, grandeur TEXT NOT NULL, ts INTEGER NOT NULL, valeur REAL NOT NULL,
        PRIMARY KEY (sujet, grandeur, ts)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS heure (
        sujet TEXT NOT NULL, grandeur TEXT NOT NULL, ts INTEGER NOT NULL,
        moy REAL NOT NULL, min REAL NOT NULL, max REAL NOT NULL, n INTEGER NOT NULL,
        PRIMARY KEY (sujet, grandeur, ts)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS journal (
        id INTEGER PRIMARY KEY, heure INTEGER NOT NULL, categorie TEXT NOT NULL, gravite TEXT NOT NULL,
        titre TEXT NOT NULL, detail TEXT, origine TEXT);
      CREATE INDEX IF NOT EXISTS journal_heure ON journal (heure);
      CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS gaz (periode TEXT PRIMARY KEY, chauffage REAL, ecs REAL) WITHOUT ROWID;
    `);
  }

  // Copie cohérente de la base pendant que l'app tourne (sauvegarde, EXP-06).
  copier(fichier: string) {
    fs.rmSync(fichier, { force: true });
    this.db.prepare("VACUUM INTO ?").run(fichier);
  }

  fermer() {
    if (this.db.isOpen) this.db.close();
  }

  private transaction(f: () => void) {
    this.db.exec("BEGIN");
    try {
      f();
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  private meta(cle: string): number | null {
    const r = this.db.prepare("SELECT valeur FROM meta WHERE cle = ?").get(cle) as { valeur: string } | undefined;
    return r ? Number(r.valeur) : null;
  }
  private poserMeta(cle: string, v: number) {
    this.db.prepare("INSERT OR REPLACE INTO meta (cle, valeur) VALUES (?, ?)").run(cle, String(v));
  }

  // ---- historique
  // Un lot par minute (DON-06) ; ts arrondi à la minute.
  ecrire(ts: number, lignes: Ligne[]) {
    const t = Math.floor(ts / MIN) * MIN;
    const ins = this.db.prepare("INSERT OR REPLACE INTO minute (sujet, grandeur, ts, valeur) VALUES (?, ?, ?, ?)");
    this.transaction(() => { for (const l of lignes) ins.run(l.sujet, l.grandeur, t, l.valeur); });
  }

  // Moyennes horaires des heures complètes pas encore agrégées (rattrape un arrêt), purge une fois par jour (DON-02).
  entretenir(maintenant: number) {
    const limite = Math.floor(maintenant / HEURE) * HEURE;
    let depuis = this.meta("agrege_jusqua");
    if (depuis === null) {
      const r = this.db.prepare("SELECT min(ts) AS m FROM minute").get() as { m: number | null };
      depuis = r.m === null ? limite : Math.floor(r.m / HEURE) * HEURE;
    }
    if (depuis < limite) {
      const d = depuis;
      this.transaction(() => {
        this.db.prepare(`
          INSERT OR REPLACE INTO heure (sujet, grandeur, ts, moy, min, max, n)
          SELECT sujet, grandeur, CAST(ts / ${HEURE} AS INTEGER) * ${HEURE} AS h,
                 ROUND(avg(valeur), 3), min(valeur), max(valeur), count(*)
          FROM minute WHERE ts >= ? AND ts < ? GROUP BY sujet, grandeur, h`).run(d, limite);
        this.poserMeta("agrege_jusqua", limite);
      });
    }
    const purge = this.meta("purge");
    if (purge === null || maintenant - purge >= JOUR) {
      this.transaction(() => {
        this.db.prepare("DELETE FROM minute WHERE ts < ?").run(maintenant - RETENTION.minute);
        this.db.prepare("DELETE FROM heure WHERE ts < ?").run(maintenant - RETENTION.heure);
        this.db.prepare("DELETE FROM journal WHERE heure < ?").run(maintenant - RETENTION.journal);
        this.poserMeta("purge", maintenant);
      });
    }
  }

  // Séries d'un sujet sur [debut ; fin[, regroupées en seaux de `pas` alignés sur `debut`.
  // Détail minute si la période est dans les 30 derniers jours, sinon moyennes horaires (pondérées).
  lire(sujet: string, debut: number, fin: number, pas: number, maintenant: number): Historique | { erreur: string } {
    if (![debut, fin, pas].every(Number.isFinite) || fin <= debut) return { erreur: "debut < fin attendus (ms)" };
    const source = debut >= maintenant - RETENTION.minute ? "minute" : "heure";
    pas = Math.max(Math.round(pas), source === "minute" ? MIN : HEURE);
    if ((fin - debut) / pas > SEAUX_MAX) return { erreur: `trop de points : pas d'au moins ${Math.ceil((fin - debut) / SEAUX_MAX)} ms` };
    const seau = `? + CAST((ts - ?) / ? AS INTEGER) * ?`;
    const sql = source === "minute"
      ? `SELECT grandeur, ${seau} AS t, ROUND(avg(valeur), 2) AS moy, min(valeur) AS mn, max(valeur) AS mx
         FROM minute WHERE sujet = ? AND ts >= ? AND ts < ? GROUP BY grandeur, t ORDER BY grandeur, t`
      : `SELECT grandeur, ${seau} AS t, ROUND(sum(moy * n) / sum(n), 2) AS moy, min(min) AS mn, max(max) AS mx
         FROM heure WHERE sujet = ? AND ts >= ? AND ts < ? GROUP BY grandeur, t ORDER BY grandeur, t`;
    const lignes = this.db.prepare(sql).all(debut, debut, pas, pas, sujet, debut, fin) as
      { grandeur: string; t: number; moy: number; mn: number; mx: number }[];
    const series: Record<string, Point[]> = {};
    for (const l of lignes) (series[l.grandeur] ??= []).push([l.t, l.moy, l.mn, l.mx]);
    return { sujet, debut, fin, pas, source, series };
  }

  // ---- gaz (CON-03) : kWh par jour (« AAAA-MM-JJ ») ou par mois (« AAAA-MM »), gardés sans limite (quelques Ko par an).
  // Une grandeur absente ne remplace pas celle déjà notée.
  noterGaz(periode: string, v: Partial<ConsoGaz>) {
    if (!/^\d{4}-\d{2}(-\d{2})?$/.test(periode)) throw new Error(`période de gaz invalide : ${periode}`);
    this.db.prepare(`INSERT INTO gaz (periode, chauffage, ecs) VALUES (?, ?, ?) ON CONFLICT (periode) DO UPDATE SET
      chauffage = coalesce(excluded.chauffage, chauffage), ecs = coalesce(excluded.ecs, ecs)`).run(periode, v.chauffage ?? null, v.ecs ?? null);
  }

  gaz(): Gaz {
    const lignes = this.db.prepare("SELECT periode, chauffage, ecs FROM gaz ORDER BY periode").all() as
      { periode: string; chauffage: number | null; ecs: number | null }[];
    return {
      jours: lignes.filter((l) => l.periode.length === 10).map(({ periode, ...v }) => ({ jour: periode, ...v })),
      mois: lignes.filter((l) => l.periode.length === 7).map(({ periode, ...v }) => ({ mois: periode, ...v })),
    };
  }

  // ---- continuité (critère de fin de P1 : 7 jours d'affilée sans trou, demande calculée et chauffe réelle comparables).
  // Un créneau de 15 min est complet si, à au moins une minute, la chauffe réelle est connue et aucune pièce retenue n'est
  // muette ; un jour est sans trou si tous ses créneaux écoulés le sont. Accord = part des minutes où la demande calculée
  // (`chauffe`) et la chauffe réelle coïncident. `serie` : jours sans trou d'affilée jusqu'à hier.
  continuite(maintenant: number, jours = 14): Continuite {
    const minuit = (k: number) => { const d = new Date(maintenant); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + k); return d.getTime(); };
    const debut = minuit(-(jours - 1));
    const lignes = this.db.prepare(`SELECT ts,
        max(CASE WHEN grandeur = 'chauffe' THEN valeur END) AS dem,
        max(CASE WHEN grandeur = 'chauffeReelle' THEN valeur END) AS reel,
        max(CASE WHEN grandeur = 'muettes' THEN valeur END) AS mu
      FROM minute WHERE sujet = 'chaudiere' AND grandeur IN ('chauffe', 'chauffeReelle', 'muettes') AND ts >= ? AND ts < ?
      GROUP BY ts`).all(debut, maintenant) as { ts: number; dem: number | null; reel: number | null; mu: number | null }[];
    const complets = new Set<number>(), accord = new Map<number, [number, number]>();   // jour (minuit) → [minutes égales, minutes comparées]
    for (const l of lignes) {
      if (l.reel !== null && l.mu === 0) complets.add(Math.floor(l.ts / CRENEAU));
      if (l.reel !== null && l.dem !== null) {
        const j = new Date(l.ts).setHours(0, 0, 0, 0), a = accord.get(j) ?? [0, 0];
        a[0] += l.dem === l.reel ? 1 : 0; a[1]++; accord.set(j, a);
      }
    }
    const r: Continuite = { jours: [], serie: 0 };
    for (let k = -(jours - 1); k <= 0; k++) {
      const d = minuit(k), f = Math.min(minuit(k + 1), maintenant);
      let n = 0, ok = 0;
      for (let c = Math.ceil(d / CRENEAU); (c + 1) * CRENEAU <= f; c++) { n++; if (complets.has(c)) ok++; }
      const a = accord.get(d);
      r.jours.push({ jour: jourLocal(d), creneaux: n, complets: ok, accord: a ? a[0] / a[1] : null, enCours: k === 0 });
    }
    for (let i = r.jours.length - 2; i >= 0 && r.jours[i].creneaux > 0 && r.jours[i].complets === r.jours[i].creneaux; i--) r.serie++;
    return r;
  }

  // ---- journal (DON-03) : écrit tout de suite, les événements sont rares.
  noter(e: Evenement) {
    this.db.prepare("INSERT INTO journal (heure, categorie, gravite, titre, detail, origine) VALUES (?, ?, ?, ?, ?, ?)")
      .run(e.heure, e.categorie, e.gravite, e.titre, e.detail ?? null, e.origine ?? null);
  }

  // Du plus récent au plus ancien ; `avant` = id du dernier événement reçu, pour la page suivante.
  journal(o: { avant?: number; limite?: number; categories?: Categorie[]; gravites?: Gravite[] } = {}): Evenement[] {
    const cond: string[] = [], args: (string | number)[] = [];
    if (o.avant !== undefined) { cond.push("id < ?"); args.push(o.avant); }
    if (o.categories?.length) { cond.push(`categorie IN (${o.categories.map(() => "?").join(",")})`); args.push(...o.categories); }
    if (o.gravites?.length) { cond.push(`gravite IN (${o.gravites.map(() => "?").join(",")})`); args.push(...o.gravites); }
    const limite = Math.min(Math.max(1, Math.round(o.limite ?? 200)), 1_000);
    const lignes = this.db.prepare(`SELECT id, heure, categorie, gravite, titre, detail, origine FROM journal
      ${cond.length ? `WHERE ${cond.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ${limite}`).all(...args) as unknown as
      (Omit<Evenement, "detail" | "origine"> & { detail: string | null; origine: string | null })[];
    return lignes.map(({ detail, origine, ...e }) => ({ ...e, ...(detail !== null && { detail }), ...(origine !== null && { origine }) }));
  }
}
