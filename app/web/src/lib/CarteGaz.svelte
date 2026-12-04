<script lang="ts">
  // Carte Gaz de l'Historique (CON-03, PG-02, maquette historique.html) : barres par jour (7 j, 30 j) ou par mois (12 mois,
  // 2 ans) en kWh estimés par la chaudière (chauffage + eau chaude), température extérieure moyenne (Open-Meteo), total,
  // moyenne, pointe, écart avec la période précédente ; toucher une barre en donne le détail. Pas de détail par heure :
  // la chaudière ne donne que des totaux par jour.
  import type { ConsoGaz, Gaz } from "../../../commun/types.ts";
  import { lireGaz, lireHistorique } from "./connexion.svelte.ts";
  import { fr } from "./format.ts";

  type Periode = "24h" | "7j" | "30j" | "12m" | "2a";
  let { periode, decal, maintenant, connect, hier }: { periode: Periode; decal: number; maintenant: number; connect: boolean; hier: ConsoGaz } = $props();

  const JOUR = 86_400_000;
  const p2 = (v: number) => String(v).padStart(2, "0");
  const cleJour = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const fd = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString("fr-FR", o);

  // ---- données : relues toutes les 30 min (la veille arrive après minuit, les mois toutes les heures)
  let gaz = $state<Gaz | null>(null);
  $effect(() => {
    const charger = async () => { const g = await lireGaz(); if (g) gaz = g; };
    charger();
    const t = setInterval(charger, 30 * 60_000);
    return () => clearInterval(t);
  });

  let parMois = $derived(periode === "12m" || periode === "2a");
  let n = $derived(periode === "7j" ? 7 : periode === "30j" ? 30 : periode === "12m" ? 12 : 24);
  let aujourdhui = $derived(cleJour(new Date(maintenant)));   // ne change qu'à minuit

  // Seaux de la période décalée de k périodes : jours jusqu'à hier, ou mois jusqu'au mois en cours (partiel).
  function seaux(k: number) {
    const [a, m, j] = aujourdhui.split("-").map(Number);
    return Array.from({ length: n }, (_, i) => {
      if (parMois) {
        const o = i - (n - 1) - n * k, debut = new Date(a, m - 1 + o, 1);
        return { cle: cleJour(debut).slice(0, 7), debut: debut.getTime(), fin: new Date(a, m + o, 1).getTime(), enCours: o === 0 };
      }
      const o = i - n - n * k, debut = new Date(a, m - 1, j + o);
      return { cle: cleJour(debut), debut: debut.getTime(), fin: new Date(a, m - 1, j + o + 1).getTime(), enCours: false };
    });
  }
  function barresDe(k: number) {
    const valeurs = new Map<string, ConsoGaz>(parMois ? gaz?.mois.map((g) => [g.mois, g]) : gaz?.jours.map((g) => [g.jour, g]));
    return seaux(k).map((s) => {
      const g = valeurs.get(s.cle);
      const total = g && (g.chauffage !== null || g.ecs !== null) ? (g.chauffage ?? 0) + (g.ecs ?? 0) : null;
      return { ...s, total, chauffage: g?.chauffage ?? null, ecs: g?.ecs ?? null };
    });
  }
  let barres = $derived(periode === "24h" ? [] : barresDe(decal));
  let prec = $derived(periode === "24h" ? [] : barresDe(decal + 1));

  // ---- température extérieure moyenne par seau (moyennes journalières de l'historique météo)
  let exterieur = $state<Map<string, number>>(new Map());
  let plage = $derived(barres.length ? `${barres[0].debut}-${barres.at(-1)!.fin}` : "");
  $effect(() => {
    if (!plage) return;
    const [debut, fin] = plage.split("-").map(Number), mensuel = parMois;
    let annule = false;
    lireHistorique("meteo", debut, fin, JOUR).then((h) => {
      if (annule || !h) return;
      const somme = new Map<string, [number, number]>();
      for (const p of h.series.exterieur ?? []) {
        const c = cleJour(new Date(p[0] + JOUR / 2)), cle = mensuel ? c.slice(0, 7) : c;   // + 12 h : seaux décalés d'1 h en été
        const s = somme.get(cle) ?? [0, 0];
        somme.set(cle, [s[0] + p[1], s[1] + 1]);
      }
      exterieur = new Map([...somme].map(([c, [t, k]]) => [c, t / k]));
    });
    return () => { annule = true; };
  });

  // ---- graphe (mêmes dimensions que la maquette)
  const W = 636, H = 260, G = 34, D = 30, BAS = H - 28;
  let avecDonnees = $derived(barres.filter((b) => b.total !== null));
  let max = $derived(Math.max(...avecDonnees.map((b) => b.total!), 0) * 1.1 || 1);
  let lw = $derived((W - G - D) / Math.max(n, 1));
  let bw = $derived(Math.max(lw * 0.68, 2));
  const yg = (v: number) => 8 + (1 - v / max) * (BAS - 8);
  let grille = $derived.by(() => {
    const r5 = max / 5, p10 = 10 ** Math.floor(Math.log10(r5)), f = r5 / p10;
    const pas = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p10, r: number[] = [];
    for (let v = 0; v <= max + 1e-9; v += pas) r.push(v);
    return r;
  });
  let ext = $derived(barres.map((b) => exterieur.get(b.cle) ?? null));
  let bornesExt = $derived.by(() => {
    const v = ext.filter((t): t is number => t !== null);
    return v.length ? { lo: Math.floor(Math.min(...v) - 1), hi: Math.ceil(Math.max(...v) + 1) } : null;
  });
  const ye = (v: number) => bornesExt ? 8 + ((bornesExt.hi - v) / (bornesExt.hi - bornesExt.lo || 1)) * (BAS - 8) : 0;
  let cheminExt = $derived.by(() => {
    let s = "", ouvert = false;
    ext.forEach((t, i) => {
      if (t === null) { ouvert = false; return; }
      s += `${ouvert ? "L" : "M"}${(G + i * lw + lw / 2).toFixed(1)} ${ye(t).toFixed(1)} `;
      ouvert = true;
    });
    return s;
  });
  const etiquette = (ms: number) => parMois ? fd(ms, { month: "short" }).replace(".", "")
    : periode === "7j" ? fd(ms, { weekday: "short" }).replace(".", "") : fd(ms, { day: "numeric", month: "short" }).replace(".", "");
  let reperes = $derived.by(() => {
    const k = Math.min(n, periode === "7j" ? 7 : periode === "30j" ? 5 : 6);
    return Array.from({ length: k }, (_, j) => Math.round((j * (n - 1)) / (k - 1)));
  });

  // ---- total, statistiques, écart avec la période précédente (seulement à nombre de seaux mesurés égal)
  const somme = (l: { total: number | null }[]) => l.reduce((a, b) => a + (b.total ?? 0), 0);
  const kwh = (v: number) => (v >= 100 ? String(Math.round(v)) : fr(v));
  let total = $derived(somme(avecDonnees));
  let stats = $derived.by(() => {
    if (!avecDonnees.length) return [];
    const pointe = avecDonnees.reduce((a, b) => (b.total! > a.total! ? b : a));
    const precMes = prec.filter((b) => b.total !== null);
    const ecart = precMes.length === avecDonnees.length && somme(precMes) > 0 ? ((total - somme(precMes)) / somme(precMes)) * 100 : null;
    const e = ext.filter((t): t is number => t !== null);
    return [
      ["Moyenne", kwh(total / avecDonnees.length), `kWh / ${parMois ? "mois" : "jour"}`, ""],
      ["Pointe", kwh(pointe.total!), "kWh", ""],
      ["Extérieur moy.", e.length ? fr(e.reduce((a, t) => a + t, 0) / e.length) : "—", "°C", ""],
      ["vs précédente", ecart === null ? "—" : Math.round(Math.abs(ecart)) === 0 ? "=" : `${ecart > 0 ? "+" : "−"}${Math.round(Math.abs(ecart))}`, ecart === null || Math.round(Math.abs(ecart)) === 0 ? "" : "%",
        ecart === null ? "" : ecart > 0 ? "hausse" : "baisse"],
    ];
  });

  // ---- résumé (24 h, ou jours pas encore mesurés) : hier, mois en cours, même mois l'an dernier
  const totalDe = (g?: ConsoGaz | null) => (g && (g.chauffage !== null || g.ecs !== null) ? (g.chauffage ?? 0) + (g.ecs ?? 0) : null);
  const detail = (g?: ConsoGaz | null) => (g && totalDe(g) !== null ? `chauffage ${g.chauffage ?? "—"} · ECS ${g.ecs ?? "—"}` : "");
  let resume = $derived.by(() => {
    const ici = new Date(maintenant), a = ici.getFullYear(), m = ici.getMonth() + 1;
    const mois = new Map(gaz?.mois.map((g) => [g.mois, g]));
    const nom = fd(new Date(a, m - 1, 1).getTime(), { month: "long" });
    return [
      { k: "Hier", g: hier, sous: detail(hier) },
      { k: `${nom} (en cours)`, g: mois.get(`${a}-${p2(m)}`), sous: detail(mois.get(`${a}-${p2(m)}`)) },
      { k: `${nom} ${a - 1}`, g: mois.get(`${a - 1}-${p2(m)}`), sous: detail(mois.get(`${a - 1}-${p2(m)}`)) },
    ].map((r) => ({ ...r, v: totalDe(r.g) }));
  });
  let enResume = $derived(periode === "24h" || (!parMois && !avecDonnees.length));

  // ---- lecture au doigt
  let choisie = $state<number | null>(null);
  $effect(() => { void periode; void decal; choisie = null; });
  let graphe = $state<HTMLDivElement>();
  function lire(ev: PointerEvent) {
    const r = graphe!.getBoundingClientRect(), k = r.width / W, i = Math.floor(((ev.clientX - r.left) / k - G) / lw);
    choisie = i >= 0 && i < n && barres[i]?.total !== null ? i : null;
  }
  let bulle = $derived.by(() => {
    if (choisie === null || !barres[choisie] || barres[choisie].total === null) return null;
    const b = barres[choisie], largeur = graphe?.getBoundingClientRect().width ?? W, k = largeur / W, t = ext[choisie];
    const quand = parMois ? `${fd(b.debut, { month: "long", year: "numeric" })}${b.enCours ? " (en cours)" : ""}` : fd(b.debut, { weekday: "short", day: "numeric", month: "short" });
    return {
      gauche: Math.min(Math.max((G + choisie * lw + lw / 2) * k, 120), largeur - 120),
      html: `${quand} · <b>${kwh(b.total!)} kWh</b> (chauffage ${b.chauffage ?? "—"} · ECS ${b.ecs ?? "—"})${t === null ? "" : ` · ext. <b>${fr(t)} °C</b>`}`,
    };
  });
</script>

<section class="carte">
  <header><h2>Gaz</h2>
    <span class="info">{#if enResume || !avecDonnees.length}{connect ? "estimation de la chaudière" : "Frisquet Connect inactif"}
      {:else}<b class="num">{kwh(total)} kWh</b> · estimation de la chaudière{/if}</span>
  </header>
  {#if !connect && !gaz?.jours.length && !gaz?.mois.length}
    <p class="inactif">Consommation de gaz : disponible avec l'émulation Frisquet Connect.</p>
  {:else if enResume}
    <div class="stats resume">
      {#each resume as r}<div><span>{r.k}</span><b class="num">{r.v === null ? "—" : kwh(r.v)}<small>kWh</small></b>{#if r.sous}<em>{r.sous}</em>{/if}</div>{/each}
    </div>
    <p class="inactif">{periode === "24h" ? "Pas de détail par heure : la chaudière ne donne que des totaux par jour et par mois. Barres en 7 j, 30 j, 12 mois et 2 ans."
      : "Barres par jour dès le premier jour mesuré : une par nuit, d'après la consommation de la veille donnée par la chaudière. Mois en 12 mois et 2 ans."}</p>
  {:else}
    <div class="graphe" bind:this={graphe} onpointerdown={(ev) => { graphe!.setPointerCapture(ev.pointerId); lire(ev); }}
      onpointermove={(ev) => { if (ev.buttons) lire(ev); }} role="presentation">
      <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none">
        {#each grille as v}
          <line x1={G} x2={W - D} y1={yg(v)} y2={yg(v)} stroke="var(--line)" />
          <text x={G - 6} y={yg(v) + 4} fill="var(--muted)" font-size="12" text-anchor="end">{Math.round(v)}</text>
        {/each}
        {#if bornesExt}
          <text x={W - D + 6} y={ye(bornesExt.hi) + 10} fill="var(--ext)" font-size="11">{bornesExt.hi}°</text>
          <text x={W - D + 6} y={ye(bornesExt.lo)} fill="var(--ext)" font-size="11">{bornesExt.lo}°</text>
        {/if}
        {#each barres as b, i}
          {#if b.total !== null}
            <rect x={G + i * lw + (lw - bw) / 2} y={yg(b.total)} width={bw} height={BAS - yg(b.total)} rx={Math.min(3, bw / 3)}
              fill={choisie === i ? "var(--sun)" : "var(--heat)"} opacity={b.enCours ? 0.6 : 1} />
          {/if}
        {/each}
        {#if cheminExt}<path d={cheminExt} stroke="var(--ext)" stroke-width="2" fill="none" />{/if}
        {#each ext as t, i}{#if t !== null}<circle cx={G + i * lw + lw / 2} cy={ye(t)} r="3" fill="var(--ext)" />{/if}{/each}
        {#each reperes as i}
          <text x={G + i * lw + lw / 2} y={H - 6} fill="var(--muted)" font-size="12" text-anchor="middle">{etiquette(barres[i].debut)}</text>
        {/each}
        {#if !avecDonnees.length && gaz}
          <text x={(W + G - D) / 2} y={BAS / 2} fill="var(--muted)" font-size="16" text-anchor="middle">
            {parMois ? "Pas de consommation connue sur ces mois" : "Pas encore de jour mesuré sur cette période"}</text>
        {/if}
      </svg>
      {#if bulle}<div class="bulle" style:left="{bulle.gauche}px">{@html bulle.html}</div>{/if}
    </div>
    <div class="legende">
      <span><i style="background:var(--heat);height:8px"></i>gaz, chauffage + eau chaude (kWh)</span>
      <span><i style="background:var(--ext)"></i>extérieur moyen</span>
    </div>
    {#if stats.length}
      <div class="stats">
        {#each stats as [k, v, u, sens]}<div><span>{k}</span><b class="num {sens}">{v}<small>{u}</small></b></div>{/each}
      </div>
    {/if}
  {/if}
</section>

<style>
  .carte { background: var(--surface); border-radius: 16px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
  .carte header { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
  .carte h2 { margin: 0; font-family: var(--font-display); font-size: 18px; font-weight: 600; }
  .carte .info { font-size: 14px; color: var(--muted); text-align: right; }
  .carte .info b { color: var(--fg); font-weight: 500; }
  .graphe { position: relative; touch-action: pan-y; }
  .graphe svg { width: 100%; display: block; font-family: "Inter Variable", Inter, sans-serif; }
  .bulle { position: absolute; top: 0; transform: translateX(-50%); background: #0a0f13; border: 1px solid var(--line); border-radius: 10px; padding: 5px 9px; font-size: 13px; color: var(--muted); white-space: nowrap; pointer-events: none; }
  .bulle :global(b) { color: var(--fg); font-weight: 500; font-variant-numeric: tabular-nums; }
  .legende { display: flex; gap: 16px; font-size: 13px; color: var(--muted); flex-wrap: wrap; }
  .legende i { display: inline-block; width: 18px; height: 4px; border-radius: 2px; vertical-align: middle; margin-right: 6px; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .stats div { background: var(--bg); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
  .stats span { font-size: 12px; color: var(--muted); }
  .stats b { font-size: 19px; }
  .stats b small { font-size: 13px; color: var(--muted); font-weight: 400; margin-left: 2px; }
  .stats b.hausse { color: var(--warn); }
  .stats b.baisse { color: var(--ok); }
  .stats.resume { grid-template-columns: repeat(3, 1fr); }
  .resume div { min-width: 0; }
  .resume em { font-style: normal; font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .inactif { margin: 0; font-size: 14px; color: var(--dim); line-height: 1.45; }
</style>
