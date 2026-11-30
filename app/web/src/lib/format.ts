export const fr = (v: number | null | undefined, decimales = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : v.toFixed(decimales).replace(".", ",");

export const heureMin = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
export const heureSec = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR");

// Âge lisible : « 3 min », « 2 h », « 3 j » (IHM-04).
export function age(ms: number) {
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${Math.max(min, 0)} min`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / 1440)} j`;
}
export const ilYa = (ms: number) => (ms < 60_000 ? "à l'instant" : `il y a ${age(ms)}`);
