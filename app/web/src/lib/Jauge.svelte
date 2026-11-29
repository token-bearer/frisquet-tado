<script lang="ts">
  // Arc 270° de 14 à 24 °C : remplissage = ambiance envoyée, trait = consigne.
  import { fr } from "./format.ts";
  let { ambiance, consigne, chauffe }: { ambiance: number; consigne: number; chauffe: boolean } = $props();

  const T0 = 14, T1 = 24, A0 = 135, A1 = 405, R = 128, C = 150;
  const ang = (t: number) => A0 + ((Math.min(Math.max(t, T0), T1) - T0) / (T1 - T0)) * (A1 - A0);
  const pt = (a: number, r = R) => [C + r * Math.cos((a * Math.PI) / 180), C + r * Math.sin((a * Math.PI) / 180)];
  const arc = (a: number, b: number) => {
    const [x0, y0] = pt(a), [x1, y1] = pt(b);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const graduations = Array.from({ length: (T1 - T0) / 2 + 1 }, (_, i) => T0 + 2 * i);
  let trait = $derived([pt(ang(consigne), R - 20), pt(ang(consigne))]);
</script>

<div class="jauge">
  <svg viewBox="0 0 300 300" aria-hidden="true">
    <path d={arc(A0, A1)} stroke="var(--line)" stroke-width="14" fill="none" stroke-linecap="round" />
    <path d={arc(A0, ang(ambiance))} stroke={chauffe ? "var(--heat)" : "var(--muted)"} stroke-width="14" fill="none" stroke-linecap="round" />
    <line x1={trait[0][0]} y1={trait[0][1]} x2={trait[1][0]} y2={trait[1][1]} stroke="var(--set)" stroke-width="4" stroke-linecap="round" />
    {#each graduations as t}
      {@const [x, y] = pt(ang(t), R + 17)}
      <text x={x} y={y + 4} fill="var(--muted)" font-size="11" text-anchor="middle">{t}</text>
    {/each}
  </svg>
  <div class="centre">
    <div class="valeur">{fr(ambiance)}<small>°C</small></div>
    <div class="lib">ambiance envoyée</div>
    <div class="cons">consigne {fr(consigne)} °C</div>
  </div>
</div>

<style>
  .jauge { position: relative; width: 300px; height: 300px; }
  svg { width: 100%; height: 100%; font-family: var(--font-text); }
  .centre { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .valeur { font-family: var(--font-display); font-weight: 300; font-size: 72px; line-height: 1; font-variant-numeric: tabular-nums; }
  .valeur small { font-size: 32px; color: var(--muted); }
  .lib { font-size: 15px; color: var(--muted); letter-spacing: 0.08em; text-transform: uppercase; margin-top: 8px; }
  .cons { margin-top: 10px; font-size: 19px; color: var(--set); }
</style>
