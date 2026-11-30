// État temps réel : WebSocket /ws (reconnexion automatique) + actions par l'API REST.
import type { Etat, Evenement, Historique, Mode, Systeme } from "../../../commun/types.ts";

export const connexion = $state<{ etat: Etat | null; en_ligne: boolean }>({ etat: null, en_ligne: false });

function ouvrir() {
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws.onopen = () => (connexion.en_ligne = true);
  ws.onmessage = (e) => (connexion.etat = JSON.parse(e.data));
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
