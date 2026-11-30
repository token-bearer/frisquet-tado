// Codes WMO d'Open-Meteo regroupés en libellés et pictos (mêmes dessins que la maquette d'accueil).
const PICTOS = {
  soleil: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="9" fill="var(--sun)"/><g stroke="var(--sun)" stroke-width="3" stroke-linecap="round"><path d="M24 5v5M24 38v5M5 24h5M38 24h5M10.6 10.6l3.5 3.5M33.9 33.9l3.5 3.5M10.6 37.4l3.5-3.5M33.9 14.1l3.5-3.5"/></g></svg>`,
  eclaircies: `<svg viewBox="0 0 48 48"><circle cx="18" cy="17" r="8" fill="var(--sun)"/><g stroke="var(--sun)" stroke-width="3" stroke-linecap="round"><path d="M18 3v3M5 17h3M8.8 7.8l2.1 2.1M27.2 7.8l-2.1 2.1"/></g><path d="M15 40h20a8 8 0 0 0 0-16 11 11 0 0 0-21 3 6.5 6.5 0 0 0 1 13Z" fill="#c9d3dc"/></svg>`,
  nuages: `<svg viewBox="0 0 48 48"><path d="M13 38h22a9 9 0 0 0 0-18 12 12 0 0 0-23 3.5A7.3 7.3 0 0 0 13 38Z" fill="#c9d3dc"/></svg>`,
  pluie: `<svg viewBox="0 0 48 48"><path d="M13 30h22a8.5 8.5 0 0 0 0-17 11.5 11.5 0 0 0-22 3.3A6.9 6.9 0 0 0 13 30Z" fill="#9fb0bf"/><g stroke="var(--set)" stroke-width="3" stroke-linecap="round"><path d="M16 35l-2 6M24 35l-2 6M32 35l-2 6"/></g></svg>`,
  neige: `<svg viewBox="0 0 48 48"><path d="M13 30h22a8.5 8.5 0 0 0 0-17 11.5 11.5 0 0 0-22 3.3A6.9 6.9 0 0 0 13 30Z" fill="#9fb0bf"/><g fill="#e7eef3"><circle cx="16" cy="37" r="2.2"/><circle cx="24" cy="41" r="2.2"/><circle cx="32" cy="37" r="2.2"/></g></svg>`,
  orage: `<svg viewBox="0 0 48 48"><path d="M13 30h22a8.5 8.5 0 0 0 0-17 11.5 11.5 0 0 0-22 3.3A6.9 6.9 0 0 0 13 30Z" fill="#9fb0bf"/><path d="M25 31l-5 8h5l-3 7 8-10h-5l3-5Z" fill="var(--sun)"/></svg>`,
  nuit: `<svg viewBox="0 0 48 48"><path d="M30 6a13 13 0 1 0 12 18A11 11 0 0 1 30 6Z" fill="#d8e0e8"/><path d="M11 42h16a6.5 6.5 0 0 0 0-13 9 9 0 0 0-17 2.6A5.3 5.3 0 0 0 11 42Z" fill="#9fb0bf"/></svg>`,
};
type Picto = keyof typeof PICTOS;

const GROUPES: [number[], string, Picto][] = [
  [[0], "Ensoleillé", "soleil"],
  [[1, 2], "Éclaircies", "eclaircies"],
  [[3], "Couvert", "nuages"],
  [[45, 48], "Brouillard", "nuages"],
  [[51, 53, 55, 56, 57], "Bruine", "pluie"],
  [[61, 63, 65, 66, 67], "Pluie", "pluie"],
  [[71, 73, 75, 77], "Neige", "neige"],
  [[80, 81, 82], "Averses", "pluie"],
  [[85, 86], "Averses de neige", "neige"],
  [[95, 96, 99], "Orage", "orage"],
];

export function temps(code: number | null, heure?: number): { libelle: string; picto: string } {
  const g = GROUPES.find(([codes]) => code !== null && codes.includes(code));
  if (!g) return { libelle: "—", picto: PICTOS.nuages };
  const nuit = heure !== undefined && (heure < 7 || heure >= 19) && (g[2] === "soleil" || g[2] === "eclaircies");
  return { libelle: g[1], picto: PICTOS[nuit ? "nuit" : g[2]] };
}
