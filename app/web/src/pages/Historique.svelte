<script lang="ts">
  // Page Historique (PG-02, maquette specifications/maquettes/historique.html) : périodes et navigation dans le temps,
  // courbe du sujet choisi avec lecture au doigt et statistiques, carte Gaz (lib/CarteGaz.svelte, CON-03), sujets en tuiles en bas.
  import { untrack } from "svelte";
  import type { Etat, Historique, Point } from "../../../commun/types.ts";
  import { lireHistorique } from "../lib/connexion.svelte.ts";
  import { fr } from "../lib/format.ts";
  import { temps } from "../lib/meteo.ts";
  import CarteGaz from "../lib/CarteGaz.svelte";

  let { etat: e, maintenant, paysage = false }: { etat: Etat; maintenant: number; paysage?: boolean } = $props();

  const MIN = 60_000, HEURE = 3_600_000, JOUR = 86_400_000;
  const PER = {
    "24h": { nom: "24 h", duree: JOUR, pas: 15 * MIN, detail: true },
    "7j": { nom: "7 j", duree: 7 * JOUR, pas: HEURE, detail: true },
    "30j": { nom: "30 j", duree: 30 * JOUR, pas: 6 * HEURE, detail: true },
    "12m": { nom: "12 mois", duree: 365 * JOUR, pas: 3 * JOUR, detail: false },
    "2a": { nom: "2 ans", duree: 730 * JOUR, pas: 6 * JOUR, detail: false },
  } as const;
  type Periode = keyof typeof PER;

  let periode = $state<Periode>("24h");
  let decal = $state(0);
  let sujet = $state(untrack(() => e.virtuelle.cible ?? e.pieces[0]?.id ?? "chaudiere"));
  let estChaud = $derived(sujet === "chaudiere"), estExt = $derived(sujet === "meteo"), estPiece = $derived(!estChaud && !estExt);
  let P = $derived(PER[periode]);
  // valeurs simples : l'horloge (15 s) ne relance la lecture que quand la fenêtre change vraiment
  let finFenetre = $derived(Math.ceil(maintenant / P.pas) * P.pas - decal * P.duree);
  let fenetre = $derived({ debut: finFenetre - P.duree, fin: finFenetre });

  // ---- lecture : sujet choisi + demande de chauffe et chauffe réelle (chaudière) sur la même fenêtre
  let lu = $state<{ s: Historique | null; ch: Historique | null } | null>(null);
  $effect(() => {
    const fin = finFenetre, pas = P.pas, debut = fin - P.duree, s = sujet;
    let annule = false;
    Promise.all([lireHistorique(s, debut, fin, pas), s === "chaudiere" || s === "meteo" ? Promise.resolve(null) : lireHistorique("chaudiere", debut, fin, pas)])
      .then(([a, b]) => { if (!annule) { lu = { s: a, ch: s === "chaudiere" ? a : b }; curseur = null; } });
    return () => { annule = true; };
  });

  // séries rangées par seau (null = pas de mesure)
  const ranger = (pts: Point[] | undefined, debut: number, pas: number, n: number) => {
    const r: (Point | null)[] = Array(n).fill(null);
    for (const p of pts ?? []) { const i = Math.round((p[0] - debut) / pas); if (i >= 0 && i < n) r[i] = p; }
    return r;
  };
  let d = $derived.by(() => {
    const h = lu?.s, pas = h?.pas ?? P.pas, debut = h?.debut ?? fenetre.debut, fin = h?.fin ?? fenetre.fin;
    const n = Math.max(2, Math.ceil((fin - debut) / pas));
    const g = h?.series ?? {};
    return {
      debut, pas, n,
      val: ranger(estExt ? g.exterieur : estChaud ? g.ambiance : g.temperature, debut, pas, n),
      cons: estExt ? Array(n).fill(null) : ranger(g.consigne, debut, pas, n),
      ch: estExt ? Array(n).fill(null) : ranger(lu?.ch?.series.chauffe, debut, pas, n),
      re: estExt ? Array(n).fill(null) : ranger(lu?.ch?.series.chauffeReelle, debut, pas, n),   // état OFV (fin de P1)
      dep: estChaud ? ranger(g.depart, debut, pas, n) : Array(n).fill(null),
    };
  });

  // ---- graphe principal (mêmes dimensions que la maquette)
  const W = 636, H = 336, G = 34, D = 30, HAUT = 8, BAS = H - 34;
  let enveloppe = $derived(!P.detail || periode === "30j");
  let bornes = $derived.by(() => {
    const v = [...d.val.flatMap((p) => (p ? [p[2], p[3]] : [])), ...d.cons.flatMap((p) => (p ? [p[1]] : []))];
    if (!v.length) return { lo: 16, hi: 22 };
    let lo = Math.floor(Math.min(...v) - 0.5), hi = Math.ceil(Math.max(...v) + 0.5);
    if (hi - lo < 4) { hi += 2; lo -= 2; }
    return { lo, hi };
  });
  const x = (i: number) => G + (i / (d.n - 1)) * (W - G - D);
  const y = (v: number) => HAUT + ((bornes.hi - v) / (bornes.hi - bornes.lo)) * (BAS - HAUT - 10);
  const yd = (v: number) => HAUT + ((70 - v) / (70 - 20)) * (BAS - HAUT - 10);   // départ chauffage, axe de droite
  let grilleY = $derived.by(() => {
    const pas = bornes.hi - bornes.lo > 12 ? 4 : 2, r: number[] = [];
    for (let v = Math.ceil(bornes.lo / pas) * pas; v <= bornes.hi; v += pas) r.push(v);
    return r;
  });
  // segments continus (une absence de mesure coupe la courbe)
  function segments(s: (Point | null)[], k: 1 | 2 | 3) {
    const r: [number, number][][] = [];
    let cur: [number, number][] = [];
    s.forEach((p, i) => { if (p) cur.push([i, p[k]]); else if (cur.length) { r.push(cur); cur = []; } });
    if (cur.length) r.push(cur);
    return r;
  }
  const chemin = (s: (Point | null)[], f: (v: number) => number, k: 1 | 2 | 3 = 1) =>
    segments(s, k).map((seg) => seg.map(([i, v], j) => `${j ? "L" : "M"}${x(i).toFixed(1)} ${f(v).toFixed(1)}`).join(" ")).join(" ");
  let zoneEnveloppe = $derived(enveloppe ? segments(d.val, 1).map((seg) => {
    const haut = seg.map(([i], j) => `${j ? "L" : "M"}${x(i).toFixed(1)} ${y(d.val[i]![3]).toFixed(1)}`).join(" ");
    const bas = [...seg].reverse().map(([i]) => `L${x(i).toFixed(1)} ${y(d.val[i]![2]).toFixed(1)}`).join(" ");
    return `${haut} ${bas} Z`;
  }).join(" ") : "");
  // bandes de chauffe : seau en chauffe plus de la moitié du temps
  const enBandes = (serie: (Point | null)[]) => {
    const r: [number, number][] = [];
    let deb: number | null = null;
    serie.forEach((p, i) => {
      const on = !!p && p[1] >= 0.5;
      if (on && deb === null) deb = i;
      if ((!on || i === d.n - 1) && deb !== null) { r.push([x(deb), Math.max(x(i) - x(deb), 2)]); deb = null; }
    });
    return r;
  };
  let bandes = $derived(enBandes(d.ch)), bandesReelles = $derived(enBandes(d.re));
  let aReelle = $derived(d.re.some(Boolean));
  let aDepart = $derived(d.dep.some(Boolean));
  let vide = $derived(!d.val.some(Boolean));

  // ---- dates
  const fd = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString("fr-FR", o);
  const fh = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const etiquetteX = (ms: number) => periode === "24h" ? fh(ms).replace(":00", " h") : periode === "7j" ? fd(ms, { weekday: "short" })
    : periode === "30j" ? fd(ms, { day: "numeric", month: "short" }) : fd(ms, { month: "short" }).replace(".", "");
  const quandPoint = (ms: number) => periode === "24h" ? `${fd(ms, { weekday: "short" })} ${fh(ms)}` : periode === "7j" ? `${fd(ms, { weekday: "short", day: "numeric" })} ${fh(ms)}`
    : periode === "30j" ? `${fd(ms, { day: "numeric", month: "short" })} ${fh(ms)}` : fd(ms, { day: "numeric", month: "short", year: "numeric" });
  let reperesX = $derived([0, 1, 2, 3, 4].map((k) => {
    const i = Math.round((k * (d.n - 1)) / 4);
    return { x: x(i), ancre: k === 0 ? "start" : k === 4 ? "end" : "middle", txt: decal === 0 && k === 4 && P.detail ? "maint." : etiquetteX(d.debut + i * d.pas) };
  }));
  let quand = $derived.by(() => {
    const { debut, fin } = fenetre;
    if (periode === "24h") return [decal === 0 ? "Dernières 24 h" : fd(fin, { weekday: "short", day: "numeric", month: "short" }),
      `${fd(debut, { day: "numeric", month: "short" })} ${fh(debut)} → ${decal === 0 ? "maint." : fh(fin)}`];
    if (periode === "7j" || periode === "30j") return [decal === 0 ? (periode === "7j" ? "7 derniers jours" : "30 derniers jours") : periode === "7j" ? "Semaine" : "30 jours",
      `${fd(debut, { day: "numeric", month: "short" })} → ${fd(fin, { day: "numeric", month: "short" })}`];
    return [decal === 0 ? (periode === "12m" ? "12 derniers mois" : "2 dernières années") : periode === "12m" ? "12 mois" : "2 ans",
      `${fd(debut, { month: "short", year: "numeric" })} → ${fd(fin, { month: "short", year: "numeric" })}`];
  });
  let precPossible = $derived(fenetre.debut > maintenant - 730 * JOUR);

  // ---- titre, légende, statistiques
  let piece = $derived(e.pieces.find((p) => p.id === sujet));
  let nom = $derived(estChaud ? "Chaudière" : estExt ? "Météo" : piece?.nom ?? sujet);
  let info = $derived(estChaud ? (e.liens.ecritureOfv ? "ambiance envoyée · cible du moment" : "ambiance calculée · cible du moment")
    : estExt ? "température extérieure · Open-Meteo" : `consigne tado ${fr(piece?.consigne)} °C`);
  const moy = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  let stats = $derived.by(() => {
    const v = d.val.filter((p): p is Point => !!p);
    if (!v.length) return [];
    const m = fr(moy(v.map((p) => p[1]))), mn = fr(Math.min(...v.map((p) => p[2]))), mx = fr(Math.max(...v.map((p) => p[3])));
    // durée de chauffe : moyenne 0/1 des seaux mesurés × durée du seau
    const duree = (k: string, s: (Point | null)[]): [string, string, string] => {
      const mn = s.reduce((a, p) => a + (p ? p[1] : 0), 0) * (d.pas / MIN), hh = Math.floor(mn / 60);
      return [k, !s.some(Boolean) ? "—" : hh >= 48 ? String(Math.round(hh / 24)) : `${hh} h ${String(Math.round(mn % 60)).padStart(2, "0")}`, hh >= 48 ? "jours" : ""];
    };
    const chauffe = duree("Chauffe", d.ch);
    if (estExt) return [["Moyenne", m, "°C"], ["Min", mn, "°C"], ["Max", mx, "°C"],
      ["Degrés-jours", String(Math.round(v.reduce((a, p) => a + Math.max(18 - p[1], 0), 0) * d.pas / JOUR)), "DJU"]];
    if (estChaud) {
      const dep = d.dep.filter((p): p is Point => !!p);
      return [["Ambiance moy.", m, "°C"], ["Départ max", dep.length ? String(Math.round(Math.max(...dep.map((p) => p[3])))) : "—", "°C"],
        duree("Chauffe demandée", d.ch), duree("Chauffe réelle", d.re)];
    }
    return [["Moyenne", m, "°C"], ["Min", mn, "°C"], ["Max", mx, "°C"], chauffe];
  });

  // ---- lecture au doigt
  let curseur = $state<number | null>(null);
  let graphe: HTMLDivElement;
  function lire(ev: PointerEvent) {
    const r = graphe.getBoundingClientRect(), k = r.width / W;
    const i = Math.round((((ev.clientX - r.left) / k - G) / (W - G - D)) * (d.n - 1));
    if (i >= 0 && i < d.n) curseur = i;
  }
  let bulle = $derived.by(() => {
    if (curseur === null) return null;
    const v = d.val[curseur], c = d.cons[curseur], dp = d.dep[curseur];
    if (!v) return null;
    const largeur = graphe?.getBoundingClientRect().width ?? W, k = largeur / W;
    return {
      gauche: Math.min(Math.max(x(curseur) * k, 90), largeur - 90),
      html: `${quandPoint(v[0])} · <b>${fr(v[1])} °C</b>${c && !estExt ? ` · consigne <b>${fr(c[1])}</b>` : ""}${dp ? ` · départ <b>${Math.round(dp[1])} °C</b>` : ""}`,
    };
  });

  // ---- tuiles des sujets : valeur actuelle et tendance 24 h (relue toutes les 5 min)
  let tendances = $state<Record<string, number[]>>({});
  let ids = $derived(e.pieces.map((p) => p.id).join(","));
  $effect(() => {
    const liste = ids.split(",").filter(Boolean);
    const charger = async () => {
      const fin = Math.ceil(Date.now() / (15 * MIN)) * 15 * MIN, debut = fin - JOUR;
      const r: Record<string, number[]> = {};
      await Promise.all([...liste, "chaudiere", "meteo"].map(async (s) => {
        const h = await lireHistorique(s, debut, fin, 15 * MIN);
        const g = h?.series ?? {};
        r[s] = (s === "chaudiere" ? g.ambiance : s === "meteo" ? g.exterieur : g.temperature)?.map((p) => p[1]) ?? [];
      }));
      tendances = r;
    };
    charger();
    const t = setInterval(charger, 5 * MIN);
    return () => clearInterval(t);
  });
  const spark = (v: number[]) => {
    if (v.length < 2) return "";
    const lo = Math.min(...v), k = Math.max(...v) - lo || 1;
    return v.map((t, i) => `${i ? "L" : "M"}${((i / (v.length - 1)) * 100).toFixed(1)} ${(18 - ((t - lo) / k) * 16).toFixed(1)}`).join(" ");
  };
  const FLAMME = `<path fill="var(--heat)" d="M12 2c1 3.5 5 5.6 5 10.3A5 5 0 0 1 12 17.5a5 5 0 0 1-5-5.2c0-2 1-3.4 2-4.5.3 1.6 1.2 2.6 2.2 2.9C11 8.4 11.2 5 12 2Zm0 20a3.6 3.6 0 0 1-3.6-3.5h7.2A3.6 3.6 0 0 1 12 22Z"/>`;
  let fixes = $derived([
    { id: "chaudiere", nom: "Chaudière", picto: `<svg viewBox="0 0 24 24" aria-hidden="true">${FLAMME}</svg>`, val: e.virtuelle.ambiance, coul: "var(--heat)" },
    { id: "meteo", nom: "Météo", picto: temps(e.meteo.code, new Date(maintenant).getHours()).picto, val: e.meteo.temperature, coul: "var(--ext)" },
  ]);
  function choisir(id: string) { sujet = id; }
  function changerPeriode(p: Periode) { periode = p; decal = 0; }
</script>

<div class="page" class:paysage>
  <div class="tete">
    <div class="periodes">
      {#each Object.entries(PER) as [id, p]}
        <button type="button" aria-pressed={periode === id} onclick={() => changerPeriode(id as Periode)}>{p.nom}</button>
      {/each}
    </div>
    <div class="nav">
      <button type="button" aria-label="Période précédente" disabled={!precPossible} onclick={() => decal++}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
      <div class="quand">{quand[0]}<small>{quand[1]}</small></div>
      <button type="button" aria-label="Période suivante" disabled={decal === 0} onclick={() => decal--}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
    </div>
  </div>

  <div class="defile">
    <section class="carte">
      <header><h2>{nom}</h2><span class="info">{info}</span></header>
      <div class="graphe" bind:this={graphe} onpointerdown={(ev) => { graphe.setPointerCapture(ev.pointerId); lire(ev); }}
        onpointermove={(ev) => { if (ev.buttons || ev.pointerType === "mouse") lire(ev); }} role="presentation">
        <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none">
          {#each grilleY as v}
            <line x1={G} x2={W - D} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={G - 6} y={y(v) + 4} fill="var(--muted)" font-size="12" text-anchor="end">{v}°</text>
          {/each}
          {#if estChaud && aDepart}
            {#each [30, 45, 60] as v}<text x={W - D + 6} y={yd(v) + 4} fill="var(--heat)" font-size="11">{v}°</text>{/each}
          {/if}
          {#each reperesX as r}<text x={r.x} y={H - 8} fill="var(--muted)" font-size="12" text-anchor={r.ancre}>{r.txt}</text>{/each}
          {#each bandes as [bx, bl]}<rect x={bx} y={BAS - 4} width={bl} height="6" rx="3" fill="var(--heat)" />{/each}
          {#each bandesReelles as [bx, bl]}<rect x={bx + 0.75} y={BAS - 13.25} width={Math.max(bl - 1.5, 1)} height="5.5" rx="2.75" fill="none" stroke="var(--heat)" stroke-width="1.5" />{/each}
          {#if enveloppe}<path d={zoneEnveloppe} fill={estExt ? "rgba(159,176,191,.16)" : "rgba(231,238,243,.10)"} />{/if}
          {#if !estExt}<path d={chemin(d.cons, y)} stroke="var(--set)" stroke-width="2" fill="none" stroke-dasharray={enveloppe ? "none" : "6 5"} opacity={enveloppe ? 0.7 : 1} />{/if}
          {#if estChaud && aDepart}<path d={chemin(d.dep, yd)} stroke="var(--heat)" stroke-width="1.8" fill="none" opacity="0.9" />{/if}
          <path d={chemin(d.val, y)} stroke={estExt ? "var(--ext)" : "var(--fg)"} stroke-width="2.4" fill="none" />
          {#if vide && lu}<text x={(W + G - D) / 2} y={(HAUT + BAS) / 2} fill="var(--muted)" font-size="16" text-anchor="middle">Pas encore de mesures sur cette période</text>{/if}
          {#if curseur !== null && d.val[curseur]}
            <line x1={x(curseur)} x2={x(curseur)} y1={HAUT} y2={BAS} stroke="var(--muted)" stroke-dasharray="3 3" />
            <circle cx={x(curseur)} cy={y(d.val[curseur]![1])} r="5" fill={estExt ? "var(--ext)" : "var(--fg)"} />
            {#if d.cons[curseur] && !estExt}<circle cx={x(curseur)} cy={y(d.cons[curseur]![1])} r="4" fill="var(--set)" />{/if}
          {/if}
        </svg>
        {#if bulle}<div class="bulle" style:left="{bulle.gauche}px">{@html bulle.html}</div>{/if}
      </div>
      <div class="legende">
        <span><i style:background={estExt ? "var(--ext)" : "var(--fg)"}></i>{estExt ? "température extérieure" : estChaud ? "ambiance" : "température"}{enveloppe ? " (moyenne, min–max)" : ""}</span>
        {#if !estExt}<span><i style="background:var(--set)"></i>consigne{estChaud ? "" : " tado"}</span>{/if}
        {#if estChaud && aDepart}<span><i style="background:var(--heat);height:2px"></i>départ chauffage</span>{/if}
        {#if !estExt}<span><i style="background:var(--heat);height:6px"></i>demande de chauffe</span>{/if}
        {#if !estExt && aReelle}<span><i style="border:1.5px solid var(--heat);height:7px;box-sizing:border-box;background:none;border-radius:3.5px"></i>chauffe réelle</span>{/if}
      </div>
      <div class="stats">
        {#each stats as [k, v, u]}<div><span>{k}</span><b class="num">{v}<small>{u}</small></b></div>{/each}
      </div>
    </section>

    <CarteGaz {periode} {decal} {maintenant} connect={e.chaudiere.gazHierChauffage !== null || e.chaudiere.temperatureECS !== null}
      hier={{ chauffage: e.chaudiere.gazHierChauffage, ecs: e.chaudiere.gazHierECS }} />
  </div>

  <div class="sujets">
    <div class="pieces">
      {#each e.pieces as p (p.id)}
        <button type="button" class="tuile" class:muette={p.muette} aria-pressed={sujet === p.id} onclick={() => choisir(p.id)}>
          <span class="nom">{p.nom}{#if p.id === e.virtuelle.cible}<span class="tag cible">cible</span>{/if}</span>
          <span class="val num">{fr(p.temperature)}<small>°C</small></span>
          <svg class="spark" viewBox="0 0 100 20" preserveAspectRatio="none"><path d={spark(tendances[p.id] ?? [])} stroke="var(--fg)" stroke-width="1.6" fill="none" opacity=".75" vector-effect="non-scaling-stroke" /></svg>
        </button>
      {/each}
    </div>
    <span class="sep" aria-hidden="true"></span>
    <div class="fixes">
      {#each fixes as f}
        <button type="button" class="tuile" aria-pressed={sujet === f.id} onclick={() => choisir(f.id)}>
          <span class="nom">{@html f.picto}{f.nom}</span>
          <span class="val num">{fr(f.val)}<small>°C</small></span>
          <svg class="spark" viewBox="0 0 100 20" preserveAspectRatio="none"><path d={spark(tendances[f.id] ?? [])} stroke={f.coul} stroke-width="1.6" fill="none" opacity=".75" vector-effect="non-scaling-stroke" /></svg>
        </button>
      {/each}
    </div>
  </div>
</div>

<style>
  .page { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 14px; --ext: #9fb0bf; }

  .tete { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .nav { flex: 0 0 auto; display: flex; align-items: center; gap: 4px; }
  .nav button { width: 44px; height: 44px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); color: var(--fg); font-size: 22px; cursor: pointer; display: grid; place-items: center; }
  .nav button:disabled { color: var(--dim); cursor: default; }
  .nav button svg { width: 22px; height: 22px; }
  .quand { width: 172px; text-align: center; font-size: 15px; color: var(--fg); white-space: nowrap; }
  .quand small { display: block; font-size: 12px; color: var(--muted); }
  .periodes { flex: 1 1 auto; min-width: 0; display: flex; gap: 2px; background: var(--surface); border-radius: 14px; padding: 4px; }
  .periodes button { flex: 1 1 auto; font-size: 16px; padding: 0 8px; white-space: nowrap; color: var(--muted); background: none; border: 0; border-radius: 10px; min-height: 46px; cursor: pointer; }
  .periodes button[aria-pressed="true"] { background: var(--set); color: #08131a; font-weight: 600; }

  /* paysage : courbe et carte gaz côte à côte, la courbe plus large */
  .paysage .defile { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); align-items: start; }
  .defile { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: none; touch-action: pan-y; display: flex; flex-direction: column; gap: 12px; padding-bottom: 14px; }
  .defile::-webkit-scrollbar { display: none; }
  .carte { background: var(--surface); border-radius: 16px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
  .carte header { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
  .carte h2 { margin: 0; font-family: var(--font-display); font-size: 18px; font-weight: 600; }
  .carte .info { font-size: 14px; color: var(--muted); text-align: right; }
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

  /* sujets en tuiles : pièces défilantes à gauche, chaudière et météo fixes à droite */
  .sujets { flex: 0 0 auto; display: flex; align-items: stretch; gap: 10px; padding-bottom: 14px; }
  .sujets .pieces { flex: 1 1 auto; min-width: 0; display: flex; gap: 10px; overflow-x: auto; scrollbar-width: none; touch-action: pan-x; margin-left: -28px; padding: 0 24px 0 28px;
    -webkit-mask-image: linear-gradient(to right, transparent 0, #000 28px, #000 calc(100% - 28px), transparent 100%);
            mask-image: linear-gradient(to right, transparent 0, #000 28px, #000 calc(100% - 28px), transparent 100%); }
  .sujets .pieces::-webkit-scrollbar { display: none; }
  .sep { flex: 0 0 1px; background: var(--line); margin: 10px 0; }
  .fixes { flex: 0 0 auto; display: flex; gap: 10px; }
  .tuile { flex: 0 0 128px; height: 112px; background: var(--surface); border: 1px solid transparent; border-radius: 14px; padding: 10px 12px 8px;
    display: flex; flex-direction: column; justify-content: space-between; text-align: left; cursor: pointer; }
  .tuile[aria-pressed="true"] { border-color: var(--set); background: var(--surface-2); }
  .tuile .nom { display: flex; align-items: center; gap: 6px; font-size: 15px; color: var(--muted); white-space: nowrap; overflow: hidden; }
  .tuile[aria-pressed="true"] .nom { color: var(--set); }
  .tuile .nom :global(svg) { width: 18px; height: 18px; flex: 0 0 auto; }
  .tuile .val { font-size: 27px; line-height: 1; }
  .tuile .val small { font-size: 15px; color: var(--muted); margin-left: 2px; }
  .tuile.muette .val { color: var(--dim); }
  .tuile .spark { width: 100%; height: 20px; display: block; }
  .tag { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; border-radius: 999px; padding: 1px 6px; border: 1px solid; }
  .tag.cible { color: var(--ok); }
</style>
