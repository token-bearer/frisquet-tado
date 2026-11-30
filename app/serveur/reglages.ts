// Réglages et mode courant persistés dans un fichier JSON à côté de la base (DON-04), relus au démarrage.
// Les variables d'environnement ne gardent que l'infrastructure (port, MQTT, chemin Matter, OFV_ECRITURE).
import fs from "node:fs";
import path from "node:path";
import { MODES, type Mode, type Reglages } from "../commun/types.ts";

export const REGLAGES_DEFAUT: Reglages = {
  consigneRepli: 20, horsGel: 7, boostMin: 30, muetteMin: 30, deficitMin: -3, deficitMax: 5, veilleMin: 5, exclues: [],
  noms: {}, meteoActive: true, latitude: null, longitude: null,
};

type Numerique = "consigneRepli" | "horsGel" | "boostMin" | "muetteMin" | "deficitMin" | "deficitMax" | "veilleMin";

// Bornes et pas des réglages numériques (mêmes que la maquette Réglages).
export const BORNES: Record<Numerique, { min: number; max: number; pas: number }> = {
  consigneRepli: { min: 15, max: 23, pas: 0.5 },
  horsGel: { min: 5, max: 12, pas: 0.5 },
  boostMin: { min: 15, max: 120, pas: 15 },
  muetteMin: { min: 10, max: 120, pas: 5 },
  deficitMin: { min: -5, max: 0, pas: 0.5 },
  deficitMax: { min: 1, max: 8, pas: 0.5 },
  veilleMin: { min: 1, max: 30, pas: 1 },
};

// Libellés et unités pour le journal et l'interface.
export const LIBELLES: Record<keyof typeof BORNES, [string, string]> = {
  consigneRepli: ["Consigne de repli", "°C"], horsGel: ["Hors gel", "°C"], boostMin: ["Durée du boost", "min"],
  muetteMin: ["Pièce muette après", "min"], deficitMin: ["Retard minimal", "°C"], deficitMax: ["Retard maximal", "°C"],
  veilleMin: ["Mise en veille après", "min"],
};

export interface Persiste {
  reglages: Reglages;
  mode: Mode;                   // dernier mode choisi (MOD-07)
}

// Valide une modification partielle : renvoie les réglages complets ou une erreur lisible.
export function appliquerReglages(actuels: Reglages, partiel: Record<string, unknown>): { reglages: Reglages } | { erreur: string } {
  const r: Reglages = { ...actuels, exclues: [...actuels.exclues], noms: { ...actuels.noms } };
  for (const [cle, v] of Object.entries(partiel)) {
    if (cle === "exclues") {
      if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return { erreur: "exclues : liste d'identifiants attendue" };
      r.exclues = [...new Set(v as string[])];
      continue;
    }
    if (cle === "noms") {
      // fusion : { id: "Nom" } renomme, { id: "" } ou null rend le nom par défaut
      if (!v || typeof v !== "object" || Array.isArray(v)) return { erreur: "noms : objet { id: nom } attendu" };
      const noms = { ...r.noms };
      for (const [id, nom] of Object.entries(v)) {
        if (nom === null || nom === "") { delete noms[id]; continue; }
        if (typeof nom !== "string" || nom.trim().length > 30) return { erreur: "noms : 30 caractères au plus" };
        noms[id] = nom.trim();
      }
      r.noms = noms;
      continue;
    }
    if (cle === "meteoActive") {
      if (typeof v !== "boolean") return { erreur: "meteoActive : booléen attendu" };
      r.meteoActive = v;
      continue;
    }
    if (cle === "latitude" || cle === "longitude") {
      const max = cle === "latitude" ? 90 : 180;
      if (v !== null && (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > max))
        return { erreur: `${cle} : nombre entre −${max} et ${max} attendu` };
      r[cle] = v === null ? null : Math.round((v as number) * 100) / 100;   // 2 décimales (≈ 1 km) : pas plus précis
      continue;
    }
    const b = BORNES[cle as keyof typeof BORNES];
    if (!b) return { erreur: `réglage inconnu : ${cle}` };
    if (typeof v !== "number" || !Number.isFinite(v) || v < b.min || v > b.max)
      return { erreur: `${cle} : nombre entre ${b.min} et ${b.max} attendu` };
    if (Math.abs(Math.round(v / b.pas) * b.pas - v) > 1e-9) return { erreur: `${cle} : pas de ${b.pas}` };
    (r[cle as keyof typeof BORNES] as number) = v;
  }
  return { reglages: r };
}

// Mode repris au démarrage (MOD-07) : le dernier mode, sauf le boost qui repart en Auto.
export const modeAuDemarrage = (m: unknown): Mode => (MODES.includes(m as Mode) && m !== "boost" ? (m as Mode) : "auto");

// Lecture tolérante : fichier absent ou abîmé → valeurs par défaut (et l'anomalie est signalée).
export function charger(fichier: string): Persiste & { anomalie?: string } {
  let brut: Partial<Persiste> = {};
  let anomalie: string | undefined;
  try {
    brut = JSON.parse(fs.readFileSync(fichier, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") anomalie = `réglages illisibles (${(e as Error).message}), valeurs par défaut`;
  }
  let reglages = REGLAGES_DEFAUT;
  if (brut.reglages && typeof brut.reglages === "object") {
    // Réglage par réglage : une valeur hors bornes est remplacée par sa valeur par défaut.
    for (const [cle, v] of Object.entries(brut.reglages)) {
      const res = appliquerReglages(reglages, { [cle]: v });
      if ("reglages" in res) reglages = res.reglages;
      else anomalie = `réglage ignoré au démarrage : ${res.erreur}`;
    }
  }
  return { reglages, mode: modeAuDemarrage(brut.mode), anomalie };
}

// Écriture atomique (fichier temporaire puis renommage) : une coupure ne laisse jamais un JSON tronqué.
export function enregistrer(fichier: string, donnees: Persiste) {
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  const tmp = `${fichier}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(donnees, null, 2) + "\n");
  fs.renameSync(tmp, fichier);
}
