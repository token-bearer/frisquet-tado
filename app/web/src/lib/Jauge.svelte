<script lang="ts">
  // Jauge demi-cercle 14 → 24 °C : remplissage jusqu'à l'ambiance, retard (ambiance → consigne) en couleur de chauffe,
  // repère de consigne ; la valeur au centre est l'ambiance (null = « Arrêt »), la consigne est écrite sous la jauge.
  import { fr } from "./format.ts";

  let { ambiance, consigne, gardeFou = false }: { ambiance: number | null; consigne: number | null; gardeFou?: boolean } = $props();

  const T0 = 14, T1 = 24, CX = 130, CY = 132, R = 106;
  const ang = (v: number) => Math.PI * (1 - (Math.min(Math.max(v, T0), T1) - T0) / (T1 - T0));
  const pt = (a: number, r = R) => [CX + r * Math.cos(a), CY - r * Math.sin(a)];
  const arc = (v0: number, v1: number) => {
    const [x0, y0] = pt(ang(v0)), [x1, y1] = pt(ang(v1));
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  let repere = $derived(consigne === null ? null : [pt(ang(consigne), R - 13), pt(ang(consigne), R + 13)]);
  let ecart = $derived(ambiance !== null && consigne !== null && Math.abs(consigne - ambiance) >= 0.05
    ? { d: arc(Math.min(ambiance, consigne), Math.max(ambiance, consigne)), coul: gardeFou ? "var(--alert)" : ambiance < consigne ? "var(--heat)" : "var(--set)" }
    : null);
</script>

<svg viewBox="0 0 260 150" aria-hidden="true">
  <path d={arc(T0, T1)} stroke="var(--line)" stroke-width="12" fill="none" stroke-linecap="round" />
  {#if ambiance !== null}
    <path d={arc(T0, ambiance)} stroke="#5d6d7b" stroke-width="12" fill="none" stroke-linecap="round" />
    {#if ecart}<path d={ecart.d} stroke={ecart.coul} stroke-width="12" fill="none" />{/if}
    <text x={CX} y={CY - 14} text-anchor="middle" fill="var(--fg)" font-family="Inter Variable, Inter" font-weight="500" font-size="44"
      style="font-variant-numeric:tabular-nums">{fr(ambiance)}<tspan font-size="20" fill="var(--muted)" font-weight="400" dx="3">°C</tspan></text>
  {:else}
    <text x={CX} y={CY - 18} text-anchor="middle" fill="var(--fg)" font-family="Inter Variable, Inter" font-weight="500" font-size="34">Arrêt</text>
  {/if}
  {#if repere}
    <line x1={repere[0][0]} y1={repere[0][1]} x2={repere[1][0]} y2={repere[1][1]} stroke="var(--set)" stroke-width="4" stroke-linecap="round" />
  {/if}
  <text x={CX - R} y={CY + 16} text-anchor="middle" fill="var(--muted)" font-family="Inter Variable, Inter" font-size="12">{T0}</text>
  <text x={CX + R} y={CY + 16} text-anchor="middle" fill="var(--muted)" font-family="Inter Variable, Inter" font-size="12">{T1}</text>
</svg>

<style>
  svg { width: 100%; height: auto; display: block; margin-top: 2px; }
</style>
