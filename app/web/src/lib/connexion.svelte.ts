// État temps réel : WebSocket /ws (reconnexion automatique) + actions par l'API REST.
import type { Continuite, Etat, Evenement, Gaz, Historique, Mode, Systeme } from "../../../commun/types.ts";

export const connexion = $state<{ etat: Etat | null; en_ligne: boolean }>({ etat: null, en_ligne: false });

// Après un redémarrage du serveur (déploiement), la page garde son ancien code : le kiosk du coffret ne se recharge
// jamais seul. À la reconnexion, on recharge si l'interface servie a changé (nom du script compilé ; rien en dev Vite).
async function nouvelleVersion() {
  try {
    const html = await (await fetch("/", { cache: "no-store" })).text();
    const script = html.match(/assets\/index-[\w-]+\.js/)?.[0];
    return !!script && !document.querySelector(`script[src*="${script}"]`);
  } catch {
    return false;
  }
}

let reconnexion = false;
function ouvrir() {
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws.onopen = async () => {
    connexion.en_ligne = true;
    if (reconnexion && (await nouvelleVersion())) location.reload();
    reconnexion = true;
  };
  ws.onmessage = (e) => { connexion.etat = JSON.parse(e.data); };
  ws.onclose = () => {
    connexion.en_ligne = false;
    setTimeout(ouvrir, 2000);
  };
}
ouvrir();

// ---- actions (IHM-07) : depuis le réseau, le serveur répond 401 « code_requis » tant que l'appareil n'est pas
// autorisé ; on ouvre alors la saisie du code (PG-05), puis on refait la requête une fois.
export const acces = $state<{ demande: { action: string; resoudre: (ok: boolean) => void } | null }>({ demande: null });
function demanderCode(action: string) {
  return new Promise<boolean>((r) => { acces.demande = { action, resoudre: (ok) => { acces.demande = null; r(ok); } }; });
}
async function agir(url: string, method: string, corps: unknown, action: string): Promise<Response | "annulé" | null> {
  const faire = () => fetch(url, { method, headers: corps === undefined ? {} : { "content-type": "application/json" }, body: corps === undefined ? undefined : JSON.stringify(corps) });
  try {
    let r = await faire();
    if (r.status === 401 && (await r.clone().json().catch(() => null))?.code === "code_requis") {
      if (!(await demanderCode(action))) return "annulé";
      r = await faire();
    }
    return r;
  } catch {
    return null;
  }
}
// erreur lisible, ou null si tout va bien
async function envoyer(url: string, method: string, corps: unknown, action: string): Promise<string | null> {
  const r = await agir(url, method, corps, action);
  if (r === "annulé") return "annulé : code non saisi";
  if (r === null) return "serveur injoignable";
  if (r.ok) return null;
  return ((await r.json().catch(() => null)) as { erreur?: string } | null)?.erreur ?? `erreur ${r.status}`;
}

export const choisirMode = (mode: Mode) => envoyer("/api/mode", "POST", { mode }, mode === "boost" ? "lancer le Boost" : "changer de mode");
export const arreterBoost = () => envoyer("/api/boost", "DELETE", undefined, "arrêter le Boost");
export const exclurePiece = (id: string, exclue: boolean) =>
  envoyer(`/api/pieces/${encodeURIComponent(id)}/exclusion`, "POST", { exclue }, exclue ? "exclure une pièce du calcul" : "reprendre une pièce dans le calcul");

// Historique d'un sujet (DON-01) : null si la lecture échoue (l'interface garde alors l'ancienne série).
export async function lireHistorique(sujet: string, debut: number, fin: number, pas: number): Promise<Historique | null> {
  try {
    const r = await fetch(`/api/historique?${new URLSearchParams({ sujet, debut: String(debut), fin: String(fin), pas: String(pas) })}`);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

const lire = async <T,>(url: string): Promise<T | null> => {
  try {
    const r = await fetch(url);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
};
export const lireSysteme = () => lire<Systeme>("/api/systeme");
export const lireGaz = () => lire<Gaz>("/api/gaz");   // CON-03
export const lireContinuite = () => lire<Continuite>("/api/continuite");   // critère de fin de P1
export const lireJournal = (q: Record<string, string>) => lire<Evenement[]>(`/api/journal?${new URLSearchParams(q)}`);

// Réglages et pièces (PG-03) : renvoient le message d'erreur du serveur, ou null si tout va bien.
export const modifierReglages = (partiel: Record<string, unknown>) => envoyer("/api/reglages", "PATCH", partiel, "modifier les réglages");
export const reglagesParDefaut = () => envoyer("/api/reglages/defaut", "POST", undefined, "rétablir les réglages par défaut");
export const retirerPiece = (id: string) => envoyer(`/api/pieces/${encodeURIComponent(id)}`, "DELETE", undefined, "retirer un tado");
export async function appairer(code: string): Promise<{ erreur: string } | { id: string; temperature: number | null; humidite: number | null }> {
  const r = await agir("/api/matter/appairage", "POST", { code }, "appairer un tado");
  if (r === "annulé") return { erreur: "annulé : code non saisi" };
  if (r === null) return { erreur: "serveur injoignable" };
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { erreur: j.erreur ?? `erreur ${r.status}` };
}

// Code d'accès (IHM-07 à 09)
export interface EtatAcces { codeDefini: boolean; longueur: number | null; modifie: number | null; bloqueJusqua: number | null; local: boolean; autorise: boolean }
export const lireAcces = () => lire<EtatAcces>("/api/acces");
export async function essayerCode(code: string): Promise<{ ok: true } | { erreur: string; restants?: number; attente?: number }> {
  try {
    const r = await fetch("/api/acces", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    return await r.json();
  } catch {
    return { erreur: "serveur injoignable" };
  }
}
export async function changerCode(code: string): Promise<string | null> {
  try {
    const r = await fetch("/api/acces/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    return r.ok ? null : ((await r.json()).erreur ?? `erreur ${r.status}`);
  } catch {
    return "serveur injoignable";
  }
}

// Sauvegarde (EXP-06) : le code est envoyé à chaque fois, même depuis l'écran du coffret (clés Matter dans l'archive).
export type RefusCode = { erreur: string; restants?: number; attente?: number };
export interface EtatSauvegarde { dernierExport: number | null; precedent: number | null; codeDefini: boolean }
export interface ResumeImport { jeton: string; nom: string; taille: number; manifeste: { app: string; version: number; date: number; historique: boolean; pieces: number }; contenu: string[] }
export const lireSauvegarde = () => lire<EtatSauvegarde>("/api/sauvegarde");
async function json<T>(r: Response): Promise<T | RefusCode> {
  return r.json().catch(() => ({ erreur: `erreur ${r.status}` }));
}
export async function exporterSauvegarde(code: string, historique: boolean): Promise<{ nom: string } | RefusCode> {
  try {
    const r = await fetch("/api/sauvegarde/export", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, historique }) });
    if (!r.ok) return json(r) as Promise<RefusCode>;
    const nom = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "frisquet.tar.gz";
    const lien = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await r.blob()), download: nom });
    lien.click();
    setTimeout(() => URL.revokeObjectURL(lien.href), 10_000);
    return { nom };
  } catch {
    return { erreur: "serveur injoignable" };
  }
}
export async function envoyerArchive(fichier: File, code: string): Promise<ResumeImport | RefusCode> {
  try {
    const r = await fetch("/api/sauvegarde/import", {
      method: "POST", body: fichier,
      headers: { "content-type": "application/octet-stream", "x-code-acces": code, "x-nom-fichier": encodeURIComponent(fichier.name) },
    });
    return json<ResumeImport>(r);
  } catch {
    return { erreur: "serveur injoignable" };
  }
}
const poster = async (url: string, corps: unknown): Promise<{ redemarrage: true } | RefusCode> => {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });
    return json(r) as Promise<{ redemarrage: true } | RefusCode>;
  } catch {
    return { erreur: "serveur injoignable" };
  }
};
// Clé USB branchée sur le Pi (CFG-07) : écran du coffret seulement.
export interface EtatCle { nom: string; taille: number; libre: number | null; archives: { nom: string; taille: number; date: number }[] }
export async function lireCle(): Promise<{ cle: EtatCle | null } | { erreur: string }> {
  try {
    const r = await fetch("/api/usb");
    const j = await r.json();
    return j.cle && "erreur" in j.cle ? { erreur: j.cle.erreur } : j;
  } catch {
    return { erreur: "serveur injoignable" };
  }
}
const posterJson = async <T>(url: string, corps: unknown): Promise<T | RefusCode> => {
  try {
    return json<T>(await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) }));
  } catch {
    return { erreur: "serveur injoignable" };
  }
};
export const exporterSurCle = (code: string, historique: boolean) => posterJson<{ nom: string }>("/api/sauvegarde/usb/export", { code, historique });
export const importerDepuisCle = (code: string, nom: string) => posterJson<ResumeImport>("/api/sauvegarde/usb/import", { code, nom });

export const appliquerImport = (jeton: string) => poster("/api/sauvegarde/appliquer", { jeton });
export const revenirAvantImport = (code: string) => poster("/api/sauvegarde/revenir", { code });
// Attend que le serveur soit reparti après un redémarrage (import, retour arrière).
export async function attendreRedemarrage(delaiMax = 90_000) {
  await new Promise((r) => setTimeout(r, 1500));
  const fin = Date.now() + delaiMax;
  while (Date.now() < fin) {
    if (connexion.en_ligne && (await lire("/api/acces"))) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}
