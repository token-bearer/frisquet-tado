<script lang="ts">
  // Cadre commun aux pages (maquettes specifications/maquettes/) : barre du haut et onglets fixes, page entre les deux.
  // Deux gabarits selon l'orientation : portrait 720 px de large (Touch Display 2, téléphone, iPad vertical), paysage
  // 1280 px sur deux colonnes (iPad horizontal, Mac, téléphone tourné) ; `zoom` adapte le gabarit à la fenêtre.
  import { acces, connexion } from "./lib/connexion.svelte.ts";
  import SaisieCode from "./lib/SaisieCode.svelte";
  import Accueil from "./pages/Accueil.svelte";
  import Historique from "./pages/Historique.svelte";
  import Diagnostic from "./pages/Diagnostic.svelte";
  import Reglages from "./pages/Reglages.svelte";
  import Veille from "./lib/Veille.svelte";
  import { alertesEnCours } from "./lib/alertes.ts";

  // Écran du coffret : le kiosk ouvre l'app avec ?coffret (veille et alerte, PG-05) ; jamais sur un navigateur du réseau.
  const COFFRET = new URLSearchParams(location.search).has("coffret");

  const MIN = 60_000;
  const PAGES = [
    { id: "accueil", nom: "Accueil", picto: `<path fill="currentColor" d="M12 3 2 11h3v9h5v-6h4v6h5v-9h3L12 3Z"/>` },
    { id: "historique", nom: "Historique", picto: `<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 3v18h18M7 15l4-5 3 3 5-7"/>` },
    { id: "reglages", nom: "Réglages", picto: `<path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.4-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.7a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.4 2.5-1c.5.4 1.1.8 1.7 1l.4 2.7h4l.4-2.7c.6-.2 1.2-.6 1.7-1l2.5 1 2-3.4L19.4 13ZM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z" transform="translate(-1 0)"/>` },
    { id: "diagnostic", nom: "Diagnostic", picto: `<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 12h4l3-8 4 16 3-8h4"/>` },
  ] as const;
  type Page = (typeof PAGES)[number]["id"];

  const lirePage = (): Page => (PAGES.find((p) => location.hash === `#/${p.id}`)?.id ?? "accueil");
  let page = $state<Page>(lirePage());

  let largeur = $state(720), hauteur = $state(1280);
  let paysage = $derived(largeur > hauteur);
  // portrait : la largeur remplit l'écran ; paysage : on tient au moins 1280 × 760, la largeur restante s'étale.
  // Le zoom est plafonné (rien de trop gros sur un 4K) : au-delà, le gabarit s'élargit (contenu fluide) jusqu'à une
  // largeur maximale, puis reste centré ; fond et barre d'onglets couvrent toute la fenêtre.
  const ZOOM_MAX = 1.15, LARGEUR_MAX = { portrait: 960, paysage: 1440 };
  let zoom = $derived(Math.min(ZOOM_MAX, paysage ? Math.min(largeur / 1280, hauteur / 760) : largeur / 720));
  let largeurEcran = $derived(Math.min(largeur / zoom, paysage ? LARGEUR_MAX.paysage : LARGEUR_MAX.portrait));
  let maintenant = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (maintenant = Date.now()), 15_000);
    return () => clearInterval(t);
  });

  let e = $derived(connexion.etat);
  let heure = $derived(new Date(maintenant).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }));

  // ---- pastilles d'état (PG-01)
  let tado = $derived.by(() => {
    const n = e?.pieces.length ?? 0, frais = e?.pieces.filter((p) => !p.muette).length ?? 0;
    return { txt: `tado ${frais}/${n}`, etat: n > 0 && frais === n ? "" : frais === 0 ? "alert" : "warn" };
  });
  let chaudiereOk = $derived(e?.chaudiere.maj != null && maintenant - e.chaudiere.maj < 15 * MIN);
  let meteoOk = $derived(e?.meteo.maj != null && maintenant - e.meteo.maj <= 60 * MIN);
</script>

<svelte:window bind:innerWidth={largeur} bind:innerHeight={hauteur} onhashchange={() => (page = lirePage())} />

<main class="ecran" class:paysage style:zoom style:width="{largeurEcran}px" style:height="{hauteur / zoom}px">
  <header class="barre">
    <span class="heure">{heure}</span>
    <div class="etats">
      <span class="puce {tado.etat}"><i></i>{tado.txt}</span>
      <span class="puce" class:alert={!chaudiereOk}><i></i>Chaudière</span>
      <span class="puce" class:warn={!meteoOk}><i></i>Météo</span>
      {#if e && !e.liens.ecritureOfv}<span class="puce ecoute"><i></i>Écoute seule</span>{/if}
    </div>
  </header>

  {#if !e}
    <p class="attente">Connexion au serveur…</p>
  {:else if page === "accueil"}
    <Accueil etat={e} {maintenant} {paysage} />
  {:else if page === "historique"}
    <Historique etat={e} {maintenant} {paysage} />
  {:else if page === "reglages"}
    <Reglages etat={e} {maintenant} {paysage} />
  {:else if page === "diagnostic"}
    <Diagnostic etat={e} {maintenant} {paysage} />
  {:else}
    <p class="attente">Page {PAGES.find((p) => p.id === page)?.nom} : à venir (lot 4).</p>
  {/if}

  {#if acces.demande}<SaisieCode action={acces.demande.action} resoudre={acces.demande.resoudre} />{/if}
  {#if COFFRET && e}<Veille veilleMin={e.reglages.veilleMin} alerte={alertesEnCours(e).length > 0} />{/if}

  <nav class="onglets" aria-label="Pages">
    {#each PAGES as p}
      <a href="#/{p.id}" aria-current={page === p.id ? "page" : undefined}><svg viewBox="0 0 24 24" aria-hidden="true">{@html p.picto}</svg>{p.nom}</a>
    {/each}
  </nav>
</main>

<style>
  .ecran { position: relative; margin: 0 auto; display: flex; flex-direction: column; padding: 22px 28px 0; gap: 14px; font-size: 22px; }
  .barre { display: flex; align-items: center; justify-content: space-between; color: var(--muted); }
  .heure { font-family: var(--font-display); font-size: 30px; color: var(--fg); font-weight: 400; font-variant-numeric: tabular-nums; }
  .etats { display: flex; gap: 8px; }
  .puce { display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 999px; background: var(--surface); border: 1px solid var(--line); font-size: 14px; color: var(--muted); white-space: nowrap; }
  .puce i { width: 9px; height: 9px; border-radius: 50%; background: var(--ok); display: inline-block; }
  .puce.warn i { background: var(--warn); }
  .puce.alert { color: var(--alert); border-color: var(--alert); }
  .puce.alert i { background: var(--alert); }
  .puce.ecoute { color: var(--warn); border-color: rgba(231, 181, 76, 0.55); }
  .puce.ecoute i { background: var(--warn); }
  .attente { flex: 1 1 auto; color: var(--muted); text-align: center; margin-top: 35vh; font-size: 18px; }
  .onglets { position: relative; flex: 0 0 auto; display: grid; grid-template-columns: repeat(4, 1fr); margin: 0 -28px; }
  /* fond et filet de la barre étendus à toute la fenêtre quand l'appli est bridée en largeur */
  .onglets::before { content: ""; position: absolute; inset: 0 -100vw; z-index: -1; background: #0a0f13; border-top: 1px solid var(--line); }
  .onglets a { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 10px 0 14px; color: var(--muted); text-decoration: none; font-size: 15px; min-height: 64px; }
  .onglets a svg { width: 26px; height: 26px; }
  .onglets a[aria-current="page"] { color: var(--fg); box-shadow: inset 0 3px 0 var(--set); }
</style>
