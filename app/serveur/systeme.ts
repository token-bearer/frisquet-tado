// État de la passerelle pour la carte « Passerelle » du Diagnostic (PG-04) : version, durée de marche, processeur,
// mémoire, stockage. Lectures Linux (température du SoC, alimentation) : null ailleurs (Mac de développement).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Systeme } from "../commun/types.ts";

function lireGit(racine: string) {
  try {
    // Sur le Pi, pas de dépôt git : app/.commit est écrit par deploiement/pi/deployer.sh.
    const fichier = path.join(racine, ".commit");
    const texte = fs.existsSync(fichier) ? fs.readFileSync(fichier, "utf8")
      : execFileSync("git", ["log", "-1", "--format=%h %ct"], { cwd: racine, encoding: "utf8", timeout: 2_000, stdio: ["ignore", "pipe", "ignore"] });
    const [commit, date] = texte.trim().split(" ");
    return { commit, date: Number(date) * 1000 };
  } catch {
    return { commit: null, date: null };
  }
}

const lireNombre = (f: string) => {
  try { return Number(fs.readFileSync(f, "utf8").trim()); } catch { return null; }
};

// Taille du dossier des données (base, journal WAL, réglages), sans descendre dans les sous-dossiers.
function tailleDossier(d: string) {
  try {
    return fs.readdirSync(d).reduce((t, f) => { const s = fs.statSync(path.join(d, f)); return t + (s.isFile() ? s.size : 0); }, 0);
  } catch {
    return null;
  }
}

// Support du système de fichiers racine (DON-08) : SSD NVMe ou microSD sur le Pi, null ailleurs.
function lireSupport() {
  try {
    const racine = fs.readFileSync("/proc/mounts", "utf8").split("\n").find((l) => l.split(" ")[1] === "/")?.split(" ")[0] ?? "";
    return racine.includes("nvme") ? "SSD NVMe" : racine.includes("mmcblk") ? "microSD" : null;
  } catch {
    return null;
  }
}

const lancer = (cmd: string, args: string[]) =>
  execFileSync(cmd, args, { encoding: "utf8", timeout: 2_000, stdio: ["ignore", "pipe", "ignore"] });

// Réseau (CFG-04) : interface de la route par défaut, DHCP si la route vient du DHCP ; null hors Linux.
function lireReseau(): Systeme["reseau"] {
  try {
    const route = JSON.parse(lancer("ip", ["-j", "-4", "route", "show", "default"]))[0];
    if (!route) return null;
    const ipv4 = os.networkInterfaces()[route.dev]?.find((a) => a.family === "IPv4");
    const dns = fs.readFileSync("/etc/resolv.conf", "utf8").split("\n").flatMap((l) => /^nameserver\s+(\S+)/.exec(l)?.[1] ?? []);
    return { interface: route.dev, dhcp: route.protocol === "dhcp", adresse: ipv4?.address ?? null, masque: ipv4?.netmask ?? null,
      passerelle: route.gateway, mac: ipv4?.mac ?? null, dns };
  } catch {
    return null;
  }
}

// Heure (CFG-04) : synchronisation par systemd-timesyncd ; null hors Linux.
function lireNtp(): Systeme["ntp"] {
  try {
    const synchronise = lancer("timedatectl", ["show", "-p", "NTPSynchronized", "--value"]).trim() === "yes";
    let serveur: string | null = null;
    try { serveur = lancer("timedatectl", ["show-timesync", "-p", "ServerName", "--value"]).trim() || null; } catch { /* timesyncd absent */ }
    return { synchronise, serveur };
  } catch {
    return null;
  }
}

export function creerSysteme(racine: string, donnees: string) {
  const version: string = JSON.parse(fs.readFileSync(path.join(racine, "package.json"), "utf8")).version ?? "?";
  const git = lireGit(racine);
  const demarrageApp = Date.now();
  return (): Systeme => {
    const millieme = lireNombre("/sys/class/thermal/thermal_zone0/temp");
    let stockage: Systeme["stockage"] = null;
    try {
      const s = fs.statfsSync(donnees);
      stockage = { total: s.blocks * s.bsize, libre: s.bavail * s.bsize, donnees: tailleDossier(donnees), support: lireSupport() };
    } catch { /* dossier absent */ }
    return {
      version, commit: git.commit, dateCommit: git.date,
      demarrageApp, demarrageMachine: Date.now() - os.uptime() * 1000,
      temperatureCpu: millieme === null ? null : millieme / 1000,
      charge: Math.round((os.loadavg()[0] / os.cpus().length) * 100),
      memoire: { totale: os.totalmem(), libre: os.freemem(), app: process.memoryUsage().rss },
      stockage,
      plateforme: `${os.platform()} ${os.arch()}`,
      hote: os.hostname(),
      adresses: Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === "IPv4" && !a.internal).map((a) => a!.address),
      fuseau: Intl.DateTimeFormat().resolvedOptions().timeZone,
      reseau: lireReseau(),
      ntp: lireNtp(),
    };
  };
}
