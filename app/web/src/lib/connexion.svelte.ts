// État temps réel : WebSocket /ws (reconnexion automatique) + actions par l'API REST.
import type { Etat, Evenement, Historique, Mode, Systeme } from "../../../commun/types.ts";

export const connexion = $state<{ etat: Etat | null; en_ligne: boolean }>({ etat: null, en_ligne: false });

function ouvrir() {
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws.onopen = () => (connexion.en_ligne = true);
  ws.onmessage = (e) => { connexion.etat = JSON.parse(e.data); };
  ws.onclose = () => {
    connexion.en_ligne = false;
    setTimeout(ouvrir, 2000);
  };
}
ouvrir();

const poster = (url: string, corps: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });

export const choisirMode = (mode: Mode) => poster("/api/mode", { mode });
export const arreterBoost = () => fetch("/api/boost", { method: "DELETE" });
export const exclurePiece = (id: string, exclue: boolean) => poster(`/api/pieces/${encodeURIComponent(id)}/exclusion`, { exclue });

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
export const lireJournal = (q: Record<string, string>) => lire<Evenement[]>(`/api/journal?${new URLSearchParams(q)}`);

// Réglages et pièces (PG-03) : renvoient le message d'erreur du serveur, ou null si tout va bien.
async function envoyer(url: string, method: string, corps?: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method, headers: corps === undefined ? {} : { "content-type": "application/json" }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    if (r.ok) return null;
    return ((await r.json().catch(() => null)) as { erreur?: string } | null)?.erreur ?? `erreur ${r.status}`;
  } catch {
    return "serveur injoignable";
  }
}
export const modifierReglages = (partiel: Record<string, unknown>) => envoyer("/api/reglages", "PATCH", partiel);
export const reglagesParDefaut = () => envoyer("/api/reglages/defaut", "POST");
export const retirerPiece = (id: string) => envoyer(`/api/pieces/${encodeURIComponent(id)}`, "DELETE");
export async function appairer(code: string): Promise<{ erreur: string } | { id: string; temperature: number | null; humidite: number | null }> {
  try {
    const r = await fetch("/api/matter/appairage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const j = await r.json();
    return r.ok ? j : { erreur: j.erreur ?? `erreur ${r.status}` };
  } catch {
    return { erreur: "serveur injoignable" };
  }
}
