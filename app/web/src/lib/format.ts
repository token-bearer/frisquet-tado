export const fr = (v: number | null | undefined, decimales = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : v.toFixed(decimales).replace(".", ",");
