// Météo Open-Meteo (EXT-01, EXT-02) : temps actuel et prévision toutes les 15 min, sans clé.
// Coordonnées des réglages, arrondies à 2 décimales (≈ 1 km). Aucun effet sur la régulation en P1 / P2.
import type { Magasin } from "../magasin.ts";
import type { Meteo } from "../../commun/types.ts";

export const PERIODE_MS = 15 * 60_000;
export const PERIMEE_MS = 60 * 60_000;   // EXT-02 : au-delà, valeur affichée périmée et lien signalé
const HEURES = 12;

export function urlOpenMeteo(latitude: number, longitude: number) {
  const q = new URLSearchParams({
    latitude: latitude.toFixed(2), longitude: longitude.toFixed(2),
    current: "temperature_2m,weather_code",
    hourly: "temperature_2m,weather_code", forecast_hours: String(HEURES),
    daily: "temperature_2m_min,temperature_2m_max,weather_code", forecast_days: "2",
    timezone: "Europe/Paris", timeformat: "unixtime",
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

interface Reponse {
  current?: { temperature_2m?: number; weather_code?: number };
  hourly?: { time?: number[]; temperature_2m?: number[]; weather_code?: number[] };
  daily?: { time?: number[]; temperature_2m_min?: number[]; temperature_2m_max?: number[]; weather_code?: number[] };
  utc_offset_seconds?: number;
}

const nombre = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Réponse Open-Meteo → Meteo (sans maj / erreur). Lève une erreur si la température actuelle manque.
export function lireReponse(r: Reponse): Pick<Meteo, "temperature" | "code" | "heures" | "jours"> {
  const temperature = nombre(r.current?.temperature_2m);
  if (temperature === null) throw new Error("réponse sans température actuelle");
  const h = r.hourly ?? {}, d = r.daily ?? {};
  const heures = (h.time ?? []).map((t, i) => ({ ts: t * 1000, temperature: nombre(h.temperature_2m?.[i]), code: nombre(h.weather_code?.[i]) }))
    .filter((x): x is Meteo["heures"][number] => x.temperature !== null && x.code !== null);
  const decalage = (r.utc_offset_seconds ?? 0) * 1000;   // dates des jours en heure de Paris
  const jours = (d.time ?? []).map((t, i) => ({
    date: new Date(t * 1000 + decalage).toISOString().slice(0, 10),
    min: nombre(d.temperature_2m_min?.[i]), max: nombre(d.temperature_2m_max?.[i]), code: nombre(d.weather_code?.[i]),
  })).filter((x): x is Meteo["jours"][number] => x.min !== null && x.max !== null && x.code !== null);
  return { temperature, code: nombre(r.current?.weather_code), heures, jours };
}

export function demarrerMeteo(magasin: Magasin, recuperer: typeof fetch = fetch, horloge = Date.now) {
  let perdu = false;
  const debut = horloge();
  const lire = async () => {
    const { meteoActive, latitude, longitude } = magasin.instantane().reglages;
    if (!meteoActive || latitude === null || longitude === null) return;
    try {
      const rep = await recuperer(urlOpenMeteo(latitude, longitude), { signal: AbortSignal.timeout(20_000) });
      if (!rep.ok) throw new Error(`HTTP ${rep.status}`);
      magasin.majMeteo({ ...lireReponse(await rep.json() as Reponse), maj: horloge(), erreur: null });
      if (perdu) magasin.noter({ categorie: "lien", gravite: "retour", titre: "Météo de nouveau à jour" });
      perdu = false;
    } catch (e) {
      const erreur = (e as Error).message;
      magasin.majMeteo({ erreur });
      const maj = magasin.instantane().meteo.maj;
      if (!perdu && horloge() - (maj ?? debut) > PERIMEE_MS) {
        perdu = true;
        magasin.noter({ categorie: "lien", gravite: "warn", titre: "Météo : pas de réponse depuis 1 h", detail: erreur });
      }
    }
  };
  // relecture immédiate quand la position ou l'activation change
  let cle = "";
  magasin.on("change", () => {
    const r = magasin.instantane().reglages, k = `${r.meteoActive}|${r.latitude}|${r.longitude}`;
    if (k !== cle) { const premier = cle === ""; cle = k; if (!premier) void lire(); }
  });
  void lire();
  return { lire, minuterie: setInterval(lire, PERIODE_MS) };
}
