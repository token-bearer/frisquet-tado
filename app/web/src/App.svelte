<script lang="ts">
  // Écran d'accueil : conçu à 720 px de large (Touch Display 2 en portrait), réduit par `zoom` sur un écran plus étroit.
  import type { Mode } from "../../commun/types.ts";
  import { connexion, choisirMode, arreterBoost } from "./lib/connexion.svelte.ts";
  import { fr } from "./lib/format.ts";
  import Jauge from "./lib/Jauge.svelte";
  import CartePiece from "./lib/CartePiece.svelte";

  // Écran provisoire (lot 1) : refait d'après les maquettes validées au lot 4.
  const MODES: [Mode, string][] = [["auto", "Auto"], ["horsgel", "Hors gel"], ["arret", "Arrêt"], ["boost", "Boost"]];

  let largeur = $state(720);
  let e = $derived(connexion.etat);
  let v = $derived(e?.virtuelle);
  let chauffe = $derived((v?.deficit ?? 0) > 0);
  let cible = $derived(e?.pieces.find((p) => p.id === v?.cible));
  let heure = $derived(e ? new Date(e.heure).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "--:--");
</script>

<svelte:window bind:innerWidth={largeur} />

<main class="ecran" style:zoom={Math.min(1, largeur / 720)}>
  <header class="barre">
    <span class="heure">{heure}</span>
    <div class="etats">
      <span class="puce" class:ko={!connexion.en_ligne}><i></i>Serveur</span>
      <span class="puce" class:ko={!e?.liens.mqtt} title="MQTT vers OpenFrisquetVisio"><i></i>Radio</span>
      <span class="puce" class:ko={!v?.piecesRetenues}>
        <i></i>{e?.liens.pieces === "simulation" ? "simu" : "tado"} {v?.piecesRetenues ?? 0}/{e?.pieces.length ?? 0}
      </span>
    </div>
  </header>

  {#if e && v}
    <section class="hero">
      <Jauge ambiance={v.ambiance} consigne={v.consigne} {chauffe} />
      <div class="infos">
        <div class="chauffe" class:arret={!chauffe}>
          <svg class="flamme" viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--heat)" d="M12 2c1 3.5 5 5.6 5 10.3A5 5 0 0 1 12 17.5a5 5 0 0 1-5-5.2c0-2 1-3.4 2-4.5.3 1.6 1.2 2.6 2.2 2.9C11 8.4 11.2 5 12 2Zm0 20a3.6 3.6 0 0 1-3.6-3.5h7.2A3.6 3.6 0 0 1 12 22Z" /></svg>
          <div>
            <strong>{chauffe ? "Demande de chauffe" : "Pas de demande"}</strong>
            <span>chaudière : {e.chaudiere.modeFonctionnement ?? "inconnue"}</span>
          </div>
        </div>
        <div class="ligne"><span class="k">Extérieur</span><span class="v">{fr(e.chaudiere.temperatureExterieure)} °C</span></div>
        <div class="ligne"><span class="k">Vue chaudière Z1</span><span class="v petit">{fr(e.chaudiere.ambianceZ1)} / {fr(e.chaudiere.consigneZ1)}</span></div>
        <div class="calcul">
          {#if v.gardeFou}
            <b>garde-fou</b> : aucune pièce depuis {e.reglages.muetteMin} min → ambiance = consigne de repli
          {:else}
            {fr(v.consigne)} − <b>{fr(v.deficit)}</b> ({cible?.nom}{v.mode === "horsgel" ? ", la plus froide" : v.mode === "auto" ? ", la plus en retard" : ""}) · mode {v.mode}
          {/if}
        </div>
      </div>
    </section>

    <div class="titre"><h2>Pièces</h2><span>consignes réglées dans tado</span></div>
    <section class="pieces">
      {#each e.pieces as p (p.id)}
        <CartePiece piece={p} cible={p.id === v.cible} />
      {/each}
    </section>

    <footer class="bas">
      <div class="modes">
        {#each MODES as [m, lib]}
          <button type="button" class:boost={m === "boost"} aria-pressed={e.mode === m}
            onclick={() => (m === "boost" && e.mode === "boost" ? arreterBoost() : choisirMode(m))}>{lib}{m === "boost" ? ` ${e.reglages.boostMin} min` : ""}</button>
        {/each}
      </div>
      <div class="pied">
        <span>écriture OFV : {e.liens.ecritureOfv ? "ACTIVE" : "désactivée"}</span>
        <span>{v.gardeFou ? "Garde-fou ACTIF" : "Garde-fou inactif"}</span>
      </div>
    </footer>
  {:else}
    <p class="attente">Connexion au serveur…</p>
  {/if}
</main>

<style>
  .ecran { width: 720px; min-height: 100vh; margin: 0 auto; display: flex; flex-direction: column; padding: 28px 32px 30px; gap: 22px; font-size: 22px; }
  .barre { display: flex; align-items: center; justify-content: space-between; color: var(--muted); font-size: 19px; }
  .heure { font-family: var(--font-display); font-size: 30px; color: var(--fg); font-variant-numeric: tabular-nums; }
  .etats { display: flex; gap: 10px; }
  .puce { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 999px; background: var(--surface); border: 1px solid var(--line); font-size: 16px; }
  .puce i { width: 9px; height: 9px; border-radius: 50%; background: var(--ok); }
  .puce.ko i { background: var(--warn); }

  .hero { display: grid; grid-template-columns: 300px 1fr; gap: 26px; align-items: center; }
  .infos { display: flex; flex-direction: column; gap: 16px; }
  .chauffe { display: flex; align-items: center; gap: 14px; padding: 16px 18px; border-radius: 18px; background: var(--heat-soft); border: 1px solid rgba(255, 143, 69, 0.35); }
  .chauffe.arret { background: var(--surface); border-color: var(--line); }
  .chauffe.arret .flamme { opacity: 0.3; }
  .flamme { width: 34px; height: 34px; flex: 0 0 auto; }
  .chauffe strong { display: block; font-size: 22px; font-weight: 600; }
  .chauffe span { color: var(--muted); font-size: 17px; }
  .ligne { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid var(--line); padding-bottom: 12px; }
  .k { color: var(--muted); font-size: 17px; }
  .v { font-family: var(--font-display); font-size: 27px; font-variant-numeric: tabular-nums; }
  .v.petit { font-size: 21px; }
  .calcul { font-family: var(--font-mono); font-size: 15px; color: var(--muted); }
  .calcul b { color: var(--fg); font-weight: 500; }

  .titre { display: flex; justify-content: space-between; align-items: baseline; }
  .titre h2 { margin: 0; font-family: var(--font-display); font-size: 21px; font-weight: 600; }
  .titre span { color: var(--muted); font-size: 15px; }
  .pieces { display: flex; flex-direction: column; gap: 10px; }

  .bas { margin-top: auto; display: flex; flex-direction: column; gap: 14px; }
  .modes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  .modes button { font-size: 19px; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 16px 6px; cursor: pointer; }
  .modes button[aria-pressed="true"] { background: var(--set); color: #08131a; border-color: var(--set); font-weight: 600; }
  .modes button.boost[aria-pressed="true"] { background: var(--heat); border-color: var(--heat); }
  .pied { display: flex; justify-content: space-between; font-family: var(--font-mono); font-size: 14px; color: var(--muted); }
  .attente { color: var(--muted); text-align: center; margin-top: 40vh; }
  @media (prefers-reduced-motion: no-preference) {
    .chauffe:not(.arret) .flamme path { transform-origin: 50% 90%; animation: vacille 2.4s ease-in-out infinite; }
  }
  @keyframes vacille { 50% { transform: scaleY(0.9) scaleX(1.04); } }
</style>
