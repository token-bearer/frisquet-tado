<script lang="ts">
  // Ligne d'une pièce (PG-01) : nom et étiquettes, mini-historique 24 h, température, retard sur la consigne ;
  // toucher la ligne déplie le détail (courbe 24 h, humidité, dernière mesure, chauffe 24 h, pile).
  import type { Historique, PieceAffichee, Point } from "../../../commun/types.ts";
  import { fr, ilYa } from "./format.ts";
  import Courbe from "./Courbe.svelte";

  let { piece, cible, ouverte, basculer, serie, chauffe, debut, fin, pas, maintenant }: {
    piece: PieceAffichee; cible: boolean; ouverte: boolean; basculer: () => void;
    serie: Historique | undefined; chauffe: Point[]; debut: number; fin: number; pas: number; maintenant: number;
  } = $props();

  let p = $derived(piece);
  let horsJeu = $derived(p.exclue || p.muette);
  let d = $derived(p.temperature !== null && p.consigne !== null ? p.consigne - p.temperature : 0);
  let larg = $derived(Math.min(Math.abs(d) / 2, 1) * 50);
  let barre = $derived(d > 0 ? `left:${50 - larg}%;width:${larg}%;background:var(--heat)` : `left:50%;width:${larg}%;background:var(--set)`);
  let txt = $derived(p.exclue ? "hors calcul" : p.muette ? "ignorée" : d > 0.05 ? `manque ${fr(d)} °C` : d < -0.05 ? `+${fr(-d)} °C au-dessus` : "à la consigne");
  let ageMesure = $derived(p.maj === null ? null : ilYa(maintenant - p.maj));
  let chauffeMin = $derived(Math.round(chauffe.reduce((a, q) => a + q[1], 0) * (pas / 60_000)));
  const PILE = { ok: "OK", faible: "faible", critique: "à changer" } as const;
  let el: HTMLElement;

  // la ligne dépliée reste visible dans la liste
  $effect(() => {
    if (ouverte) setTimeout(() => el?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 240);
  });
</script>

<div class="piece" class:ouverte class:horsjeu={horsJeu} bind:this={el}>
  <button type="button" class="entete" aria-expanded={ouverte} onclick={basculer}>
    <div>
      <div class="nom">{p.nom}
        {#if p.exclue}<span class="tag exclue">exclue</span>
        {:else if p.muette}<span class="tag muette">muette</span>
        {:else if cible}<span class="tag cible">cible</span>{/if}
      </div>
      <div class="sous">consigne {fr(p.consigne)} °C{#if p.humidite !== null} · {fr(p.humidite, 0)} %{/if}</div>
    </div>
    <Courbe temperature={serie?.series.temperature} consigne={serie?.series.consigne} {debut} {fin} {pas} largeur={116} hauteur={40} />
    <div class="t num">{fr(p.temperature)}°{#if p.muette}<small>{ageMesure ?? "jamais reçue"}</small>{/if}</div>
    <div class="ecart">
      <div class="rail"><b style={barre}></b><em></em></div>
      <div class="txt">{txt}</div>
    </div>
  </button>
  <div class="detail"><div><div class="corps">
    <Courbe temperature={serie?.series.temperature} consigne={serie?.series.consigne} {chauffe} {debut} {fin} {pas}
      largeur={600} hauteur={130} axes perime={p.muette} />
    <div class="legende">
      <span><i style="background:var(--fg)"></i>température</span>
      <span><i style="background:var(--set)"></i>consigne tado</span>
      <span><i style="background:var(--heat);height:6px"></i>demande de chauffe</span>
    </div>
    <div class="faits">
      <div><span>Humidité</span><b>{p.humidite === null ? "—" : `${fr(p.humidite, 0)} %`}</b></div>
      <div><span>Dernière mesure</span><b>{ageMesure ?? "jamais"}</b></div>
      <div><span>Chauffe 24 h</span><b>{Math.floor(chauffeMin / 60)} h {String(chauffeMin % 60).padStart(2, "0")}</b></div>
      <div><span>Pile tado</span><b class:alerte={p.pile === "critique"} class:faible={p.pile === "faible"}>{p.pile ? PILE[p.pile] : "—"}</b></div>
    </div>
  </div></div></div>
</div>

<style>
  .piece { flex: 0 0 auto; border-radius: 16px; background: var(--surface); border: 1px solid transparent; }
  .piece.ouverte { border-color: var(--set); background: var(--surface-2); }
  .entete { display: grid; grid-template-columns: 1fr 116px 96px 140px; align-items: center; gap: 12px; width: 100%; min-height: 76px;
    padding: 10px 14px 10px 16px; background: none; border: 0; text-align: left; cursor: pointer; }
  .entete:focus-visible { outline: 2px solid var(--set); outline-offset: -2px; border-radius: 16px; }
  .nom { font-size: 20px; font-weight: 500; display: flex; align-items: center; gap: 10px; white-space: nowrap; }
  .tag { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; border-radius: 999px; padding: 1px 6px; border: 1px solid; }
  .tag.cible { color: var(--ok); }
  .tag.exclue { color: var(--muted); }
  .tag.muette { color: var(--warn); }
  .sous { font-size: 14px; color: var(--muted); margin-top: 2px; }
  .t { font-size: 30px; text-align: right; }
  .t small { display: block; font-family: var(--font-text); font-size: 12px; color: var(--warn); font-weight: 400; }
  .horsjeu .nom, .horsjeu .t { color: var(--dim); }
  .horsjeu .rail b { background: var(--dim) !important; }
  .horsjeu :global(.spark) { opacity: 0.45; }
  .ecart { display: flex; flex-direction: column; gap: 6px; }
  .rail { position: relative; height: 8px; border-radius: 4px; background: var(--line); }
  .rail b { position: absolute; top: 0; bottom: 0; border-radius: 4px; }
  .rail em { position: absolute; top: -4px; width: 2px; height: 16px; background: var(--set); left: 50%; }
  .txt { font-size: 14px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .detail { display: grid; grid-template-rows: 0fr; }
  .ouverte .detail { grid-template-rows: 1fr; }
  @media (prefers-reduced-motion: no-preference) { .detail { transition: grid-template-rows 0.22s ease; } }
  .detail > div { overflow: hidden; }
  .corps { padding: 0 16px 14px; display: flex; flex-direction: column; gap: 10px; }
  .legende { display: flex; gap: 16px; font-size: 13px; color: var(--muted); }
  .legende i { display: inline-block; width: 18px; height: 4px; border-radius: 2px; vertical-align: middle; margin-right: 6px; }
  .faits { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .faits div { background: var(--surface); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 5px; }
  .faits span { font-size: 12px; color: var(--muted); }
  .faits b { font-size: 17px; font-weight: 500; font-variant-numeric: tabular-nums; }
  .faits b.faible { color: var(--warn); }
  .faits b.alerte { color: var(--alert); }
</style>
