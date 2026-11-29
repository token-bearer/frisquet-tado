// État temps réel : WebSocket /ws (reconnexion automatique) + actions par l'API REST.
import type { Etat, Mode } from "../../../commun/types.ts";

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
