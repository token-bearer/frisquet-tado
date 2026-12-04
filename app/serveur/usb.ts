// Clé USB de l'écran du coffret pour la sauvegarde (CFG-07) : détection par lsblk, montage et démontage par udisksctl
// (règle polkit posée par deploiement/pi/installer.sh) le temps de chaque opération, pour que la clé puisse être retirée
// à tout moment. Ailleurs qu'un Linux avec udisks2 (Mac de développement) : jamais de clé.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const SYSTEMES = ["vfat", "exfat", "ntfs", "ext4"];
export const TAILLE_MAX = 512 * 1024 * 1024;   // comme l'envoi depuis le réseau

interface Bloc { name: string; pkname?: string | null; path: string; tran?: string | null; type: string; fstype?: string | null; label?: string | null; size: number;
  mountpoint?: string | null; model?: string | null; vendor?: string | null; children?: Bloc[] }
interface Partition { chemin: string; nom: string; taille: number; monte: string | null }
export interface Archive { nom: string; taille: number; date: number }
export interface EtatCle { nom: string; taille: number; libre: number | null; archives: Archive[] }

async function trouver(): Promise<Partition | null> {
  let blocs: Bloc[];
  try {
    // sortie à plat ou arborescente selon les versions de lsblk : on aplatit et on relie par PKNAME
    const { stdout } = await exec("lsblk", ["-J", "-b", "-o", "NAME,PKNAME,PATH,TRAN,TYPE,FSTYPE,LABEL,SIZE,MOUNTPOINT,MODEL,VENDOR"]);
    const aplatir = (l: Bloc[]): Bloc[] => l.flatMap((b) => [b, ...aplatir((b.children ?? []).map((c) => ({ ...c, pkname: c.pkname ?? b.name })))]);
    blocs = aplatir(JSON.parse(stdout).blockdevices ?? []);
  } catch {
    return null;
  }
  for (const d of blocs.filter((b) => b.type === "disk" && b.tran === "usb")) {
    const p = [...blocs.filter((b) => b.pkname === d.name), d].find((b) => b.fstype && SYSTEMES.includes(b.fstype));
    if (!p) continue;
    const nom = [p.label, [d.vendor, d.model].map((t) => t?.trim()).filter(Boolean).join(" ")].filter(Boolean)[0] || "clé USB";
    return { chemin: p.path, nom, taille: Number(d.size), monte: p.mountpoint ?? null };
  }
  return null;
}

// Monte la clé si besoin, exécute f sur son dossier, puis la démonte si on l'a montée.
async function avecCle<T>(f: (dossier: string, p: Partition) => Promise<T> | T): Promise<T | { erreur: string }> {
  const p = await trouver();
  if (!p) return { erreur: "aucune clé USB branchée sur le Pi" };
  let dossier = p.monte;
  if (!dossier) {
    try {
      const { stdout } = await exec("udisksctl", ["mount", "-b", p.chemin, "--no-user-interaction"]);
      dossier = stdout.match(/ at (.+?)\.?\s*$/)?.[1] ?? null;
    } catch (e) {
      return { erreur: `clé USB non montée : ${((e as { stderr?: string }).stderr || String(e)).trim().slice(0, 160)}` };
    }
    if (!dossier) return { erreur: "clé USB montée à un endroit inconnu" };
  }
  try {
    return await f(dossier, p);
  } finally {
    if (!p.monte) await exec("udisksctl", ["unmount", "-b", p.chemin, "--no-user-interaction"]).catch(() => {});
  }
}

const estArchive = (n: string) => /\.(tar\.gz|tgz)$/i.test(n) && !n.startsWith(".");

// L'interface interroge toutes les 4 s : seule la détection (lsblk) est refaite, le contenu n'est relu (montage) qu'à
// l'arrivée d'une clé ou après un export. Clé absente à une détection : contenu oublié.
let memo: { cle: string; etat: EtatCle } | null = null;

export async function lireCle(): Promise<EtatCle | null | { erreur: string }> {
  const p = await trouver();
  if (!p) return (memo = null);
  const cle = `${p.chemin}|${p.nom}|${p.taille}`;
  if (memo?.cle === cle) return memo.etat;
  const r = await avecCle((dossier) => {
    const s = fs.statfsSync(dossier);
    const archives = fs.readdirSync(dossier).filter(estArchive).flatMap((nom) => {
      const st = fs.statSync(path.join(dossier, nom));
      return st.isFile() ? [{ nom, taille: st.size, date: st.mtimeMs }] : [];
    }).sort((a, b) => b.date - a.date);
    return { nom: p.nom, taille: p.taille, libre: s.bavail * s.bsize, archives };
  });
  if (!("erreur" in r)) memo = { cle, etat: r };
  return r;
}

/** Copie une archive exportée sur la clé, sans écraser une archive existante ; renvoie le nom retenu. */
export function ecrireSurCle(fichier: string, nom: string): Promise<{ nom: string } | { erreur: string }> {
  memo = null;
  return avecCle((dossier) => {
    let cible = nom;
    for (let i = 2; fs.existsSync(path.join(dossier, cible)); i++) cible = nom.replace(/\.tar\.gz$/, `-${i}.tar.gz`);
    const dest = path.join(dossier, cible);
    fs.copyFileSync(fichier, dest);
    const fd = fs.openSync(dest, "r");
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    return { nom: cible };
  }).finally(() => { memo = null; });   // une lecture pendant la copie ne doit pas garder l'ancien contenu
}

/** Lit une archive de la clé (nom simple, sans chemin). */
export function lireSurCle(nom: string): Promise<Buffer | { erreur: string }> {
  if (!estArchive(nom) || path.basename(nom) !== nom) return Promise.resolve({ erreur: "nom d'archive invalide" });
  return avecCle((dossier) => {
    const f = path.join(dossier, nom), st = fs.lstatSync(f, { throwIfNoEntry: false });
    if (!st?.isFile()) return { erreur: "archive absente de la clé" };
    if (st.size > TAILLE_MAX) return { erreur: "archive trop grosse (512 Mo au plus)" };
    return fs.readFileSync(f);
  });
}
