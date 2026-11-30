<script lang="ts">
  // Courbe 24 h d'une pièce : température (blanc), consigne tado (tirets bleu-vert), demande de chauffe (bande sous la
  // courbe, avec axes seulement). Sans axes : mini-historique (sparkline). Trou dans la ligne quand la pièce était muette.
  import type { Point } from "../../../commun/types.ts";

  let { temperature = [], consigne = [], chauffe = [], debut, fin, pas, largeur, hauteur, axes = false, perime = false }: {
    temperature?: Point[]; consigne?: Point[]; chauffe?: Point[]; debut: number; fin: number; pas: number;
    largeur: number; hauteur: number; axes?: boolean; perime?: boolean;
  } = $props();

  const PAD = $derived(axes ? 26 : 2), BAS = $derived(axes ? hauteur - 30 : hauteur - 2);
  const x = (ts: number) => PAD + ((ts + pas / 2 - debut) / (fin - debut)) * (largeur - PAD - (axes ? 6 : 4));
  let bornes = $derived.by(() => {
    const v = [...temperature, ...consigne].map((p) => p[1]);
    if (!v.length) return [16, 22];
    const min = Math.min(...v), max = Math.max(...v);
    if (!axes) return [min - 0.2, max + 0.2];
    let y0 = Math.floor(min / 2) * 2, y1 = Math.ceil(max / 2) * 2;
    if (y1 - y0 < 4) { y0 -= 2; y1 = y0 + 6; }
    return [y0, y1];
  });
  const y = (v: number) => 3 + ((bornes[1] - v) / (bornes[1] - bornes[0])) * (BAS - 6);
  // un seau sans valeur (plus de 2 pas d'écart) coupe la ligne
  const ligne = (s: Point[]) => s.map((p, i) => `${i && p[0] - s[i - 1][0] <= 2 * pas ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(" ");
  let grille = $derived(axes ? Array.from({ length: (bornes[1] - bornes[0]) / 2 + 1 }, (_, i) => bornes[0] + 2 * i) : []);
  let bandes = $derived.by(() => {
    if (!axes) return [];
    const r: [number, number][] = [];
    for (const p of chauffe) {
      if (p[1] < 0.5) continue;
      const der = r.at(-1);
      if (der && p[0] - der[1] <= pas) der[1] = p[0] + pas;
      else r.push([p[0], p[0] + pas]);
    }
    return r.map(([a, b]) => [x(a - pas / 2), Math.max(x(b - pas / 2) - x(a - pas / 2), 2)]);
  });
  let dernier = $derived(temperature.at(-1));
  let couleur = $derived(perime ? "var(--dim)" : "var(--fg)");
  const HEURES = [-24, -18, -12, -6, 0];
</script>

<svg class:courbe={axes} class:spark={!axes} viewBox="0 0 {largeur} {hauteur}" preserveAspectRatio="none" aria-hidden="true">
  {#each grille as v}
    <line x1={PAD} x2={largeur - 6} y1={y(v)} y2={y(v)} stroke="var(--line)" stroke-width="1" />
    <text x="2" y={y(v) + 4} fill="var(--muted)" font-size="11">{v}</text>
  {/each}
  {#each bandes as [bx, bl]}
    <rect x={bx} y={BAS + 5} width={bl} height="6" rx="3" fill="var(--heat)" />
  {/each}
  <path d={ligne(consigne)} stroke="var(--set)" stroke-opacity={axes ? 1 : 0.45} stroke-width={axes ? 2 : 1.5} fill="none"
    stroke-dasharray={axes ? "6 5" : "none"} vector-effect="non-scaling-stroke" />
  <path d={ligne(temperature)} stroke={couleur} stroke-width={axes ? 2.4 : 2} fill="none" vector-effect="non-scaling-stroke" />
  {#if axes}
    {#if dernier}<circle cx={x(dernier[0])} cy={y(dernier[1])} r="5" fill={couleur} />{/if}
    {#each HEURES as dh, i}
      <text x={PAD + (i / 4) * (largeur - PAD - 6)} y={hauteur - 2} fill="var(--muted)" font-size="11"
        text-anchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>{dh === 0 ? "maint." : `${dh} h`}</text>
    {/each}
  {/if}
</svg>

<style>
  svg { display: block; font-family: "Inter Variable", Inter, sans-serif; }
  .spark { width: 116px; height: 40px; }
  .courbe { width: 100%; height: 130px; }
</style>
