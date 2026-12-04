<script lang="ts">
  // Page Accueil (PG-01, maquette specifications/maquettes/accueil.html) : chaudière en tuiles avec la jauge,
  // météo, pièces (liste défilante, ligne dépliable), modes.
  import type { Etat, Historique, Mode, Point } from "../../../commun/types.ts";
  import { arreterBoost, choisirMode, lireHistorique } from "../lib/connexion.svelte.ts";
  import { age, fr, heureMin, heureSec } from "../lib/format.ts";
  import { temps } from "../lib/meteo.ts";
  import Jauge from "../lib/Jauge.svelte";
  import LignePiece from "../lib/LignePiece.svelte";

  let { etat: e, maintenant, paysage = false }: { etat: Etat; maintenant: number; paysage?: boolean } = $props();

  const MIN = 60_000, PAS = 15 * MIN, JOUR = 24 * 60 * MIN;
  const CHAUDIERE_PERIMEE = 15 * MIN;    // hypothèse : OFV publie au moins à chaque échange radio
  const METEO_PERIMEE = 60 * MIN;        // EXT-02

  let v = $derived(e.virtuelle);
  let ecoute = $derived(!e.liens.ecritureOfv);
  let arret = $derived(e.mode === "arret");
  let cible = $derived(e.pieces.find((p) => p.id === v.cible));
  let c = $derived(e.chaudiere);
  let chaudiereFraiche = $derived(c.maj !== null && maintenant - c.maj < CHAUDIERE_PERIMEE);
  let enChauffe = $derived(/chauff/i.test(c.etat ?? ""));   // « Chauffage » ou « Chauffage ECS »
  // Gaz : consommation de la veille estimée par la chaudière (kWh), chauffage + eau chaude
  let gazHier = $derived(c.gazHierChauffage === null && c.gazHierECS === null ? null : (c.gazHierChauffage ?? 0) + (c.gazHierECS ?? 0));
  let tuilesConnect = $derived([
    ["Gaz hier", gazHier === null ? null : String(Math.round(gazHier)), "kWh", "l4", `chauffage ${c.gazHierChauffage ?? "—"} kWh · eau chaude ${c.gazHierECS ?? "—"} kWh`],
    ["Eau chaude", c.temperatureECS === null ? null : fr(c.temperatureECS, 0), "°C", "l3", `mode ${c.modeECS ?? "—"}`],
    ["Départ", c.departZ1 === null ? null : fr(c.departZ1, 0), "°C", "l4", `consigne de départ ${c.consigneDepartZ1 === null ? "—" : fr(c.consigneDepartZ1)} °C`],
    ["Pression", c.pression === null ? null : fr(c.pression), "bar", "l3", "pression du circuit"],
  ] as [string, string | null, string, string, string][]);

  // ---- contexte sous la jauge
  let ctx = $derived.by(() => {
    if (arret) return "chauffage coupé";
    if (v.gardeFou) return "garde-fou · consigne de repli";
    const nom = cible?.nom ?? "";
    if (e.mode === "horsgel") return `hors gel · ${nom}, la plus froide`;
    if (e.mode === "boost") return `boost · reste ${Math.max(0, Math.ceil(((e.boostJusqua ?? 0) - maintenant) / MIN))} min · ${nom}`;
    if (ecoute && c.ambianceZ1 !== null && c.consigneZ1 !== null) return `vue chaudière : ${fr(c.ambianceZ1)} pour ${fr(c.consigneZ1)}`;
    if (v.deficit > 0.05) return `${nom} (cible) · retard ${fr(v.deficit)} °C`;
    if (v.deficit < -0.05) return `${nom} (cible) · ${fr(-v.deficit)} °C au-dessus`;
    return `${nom} (cible) · à la consigne`;
  });
  // garde-fou : depuis quand plus aucun tado (pièces prises en compte seulement), ou toutes exclues
  let toutesExclues = $derived(e.pieces.length > 0 && e.pieces.every((p) => p.exclue));
  let dernierAge = $derived.by(() => {
    const majs = e.pieces.filter((p) => !p.exclue && p.maj !== null).map((p) => p.maj!);
    return majs.length ? maintenant - Math.max(...majs) : 0;
  });

  // ---- météo : maintenant, +3 h, +6 h, +9 h, demain
  let m = $derived(e.meteo);
  let meteoReglee = $derived(e.reglages.meteoActive && e.reglages.latitude !== null && e.reglages.longitude !== null);
  let meteoPerimee = $derived(m.maj === null || maintenant - m.maj > METEO_PERIMEE);
  let actuel = $derived(temps(m.code, new Date(maintenant).getHours()));
  let previsions = $derived.by(() => {
    const h = m.heures.filter((x) => x.ts > maintenant);
    const r = [2, 5, 8].map((i) => h[i]).filter(Boolean).map((x) => {
      const heure = new Date(x.ts).getHours();
      return { quand: `${heure} h`, picto: temps(x.code, heure).picto, val: `${Math.round(x.temperature)}°` };
    });
    const demain = m.jours[1];
    if (demain) r.push({ quand: "Demain", picto: temps(demain.code).picto, val: `${Math.round(demain.min)}° / ${Math.round(demain.max)}°` });
    return r;
  });

  // ---- historiques 24 h (pièces et demande de chauffe), relus toutes les 5 min
  let series = $state<Record<string, Historique>>({});
  let fenetre = $state({ debut: 0, fin: 0 });
  let ids = $derived(e.pieces.map((p) => p.id).join(","));
  async function charger() {
    const fin = Math.ceil(Date.now() / PAS) * PAS, debut = fin - JOUR;
    const lus = await Promise.all(["chaudiere", ...ids.split(",").filter(Boolean)].map((s) => lireHistorique(s, debut, fin, PAS)));
    const r: Record<string, Historique> = {};
    for (const h of lus) if (h) r[h.sujet] = h;
    series = r;
    fenetre = { debut, fin };
  }
  $effect(() => {
    void ids;
    charger();
    const t = setInterval(charger, 5 * MIN);
    return () => clearInterval(t);
  });
  let chauffe = $derived<Point[]>(series.chaudiere?.series.chauffe ?? []);

  let ouverte = $state<string | null>(null);
  const MODES: [Mode, string][] = [["auto", "Auto"], ["horsgel", "Hors gel"], ["arret", "Arrêt"], ["boost", "Boost"]];
  const sousMode = (mode: Mode) => mode === "auto" ? "sync tado°" : mode === "horsgel" ? `${fr(e.reglages.horsGel)} °C` : mode === "arret" ? "été"
    : e.mode === "boost" ? `reste ${Math.max(0, Math.ceil(((e.boostJusqua ?? 0) - maintenant) / MIN))} min` : `${e.reglages.boostMin} min`;
</script>

<div class="page" class:paysage>
  <div class="gauche">
  <div class="titre"><h2>Chaudière</h2><span>{ecoute ? "OFV · écoute" : "OFV"}</span></div>
  <div class="tuiles">
    <div class="tuile jauge" class:gardefou={v.gardeFou && !arret}>
      {#if v.gardeFou && !arret}
        <div class="gf">
          <svg class="gf-picto" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /><path d="M12 9.5v4.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /><circle cx="12" cy="16.9" r="1.1" fill="currentColor" /></svg>
          <div class="gf-titre">Consigne de repli</div>
          <div class="gf-val num">{fr(v.consigne)}<small>°C</small></div>
          <span class="gf-ctx">{toutesExclues ? "toutes les pièces exclues" : dernierAge ? `aucun tado depuis ${age(dernierAge)}` : "aucun tado reçu"}</span>
        </div>
      {:else}
        <span class="k">{ecoute ? "Ambiance calculée" : "Ambiance envoyée"}</span>
        <Jauge ambiance={arret ? null : v.ambiance} consigne={arret ? null : v.consigne} />
        <div class="bas">
          <span class="cons num">{arret ? "consigne —" : `consigne ${fr(v.consigne)} °C`}</span>
          <span class="ctx">{ctx}</span>
        </div>
      {/if}
    </div>
    <div class="tuile etat l7" class:perime={!chaudiereFraiche} class:repos={chaudiereFraiche && !enChauffe}>
      <svg class="flamme" viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--heat)" d="M12 2c1 3.5 5 5.6 5 10.3A5 5 0 0 1 12 17.5a5 5 0 0 1-5-5.2c0-2 1-3.4 2-4.5.3 1.6 1.2 2.6 2.2 2.9C11 8.4 11.2 5 12 2Zm0 20a3.6 3.6 0 0 1-3.6-3.5h7.2A3.6 3.6 0 0 1 12 22Z" /></svg>
      <div>
        <strong>{!chaudiereFraiche ? "État inconnu" : enChauffe ? "En chauffe" : "Au repos"}</strong>
        <span>{c.maj === null ? "aucun échange radio reçu" : chaudiereFraiche ? `dernier échange radio ${heureSec(c.maj)}`
          : `dernier échange radio il y a ${age(maintenant - c.maj)} (${heureSec(c.maj)})`}</span>
      </div>
    </div>
    <!-- Frisquet Connect émulé par OFV (CON-02 à 04) : « — » grisé tant qu'aucune valeur n'est reçue -->
    {#each tuilesConnect as [k, val, u, l, titre]}
      <div class="tuile {l}" class:inactive={val === null} title={val === null ? "Connect inactif" : titre}>
        <span class="k">{k}</span><span class="v num">{val ?? "—"} <small>{u}</small></span></div>
    {/each}
  </div>

  <div class="meteo" class:perime={meteoReglee && meteoPerimee}>
    {#if !meteoReglee}
      <div class="vide">Météo : position à régler dans Réglages › Extérieur</div>
    {:else if m.maj === null}
      <div class="vide">Météo : en attente d'Open-Meteo{m.erreur ? ` (${m.erreur})` : ""}</div>
    {:else}
      <div class="now">
        {@html actuel.picto}
        <div><div class="v num">{fr(m.temperature)} °C</div>
          <div class="s">{actuel.libelle} · {meteoPerimee ? `il y a ${age(maintenant - m.maj)}` : heureMin(m.maj)}</div></div>
      </div>
      {#each previsions as p}
        <div class="prev">{p.quand}{@html p.picto}<span class="v num">{p.val}</span></div>
      {/each}
    {/if}
  </div>
  </div>
  <div class="droite">
  <div class="titre"><h2>Pièces</h2><span>{e.pieces.length} pièce{e.pieces.length > 1 ? "s" : ""}</span></div>
  <div class="pieces">
    {#each e.pieces as p (p.id)}
      <LignePiece piece={p} cible={p.id === v.cible && !arret} ouverte={ouverte === p.id} basculer={() => (ouverte = ouverte === p.id ? null : p.id)}
        serie={series[p.id]} {chauffe} debut={fenetre.debut} fin={fenetre.fin} pas={PAS} {maintenant} />
    {:else}
      <p class="aucune">Aucune pièce : appairer les tado dans Réglages › Pièces Matter.</p>
    {/each}
  </div>
  </div>
  <div class="modes">
    {#each MODES as [mode, lib]}
      <button type="button" class:boost={mode === "boost"} aria-pressed={e.mode === mode}
        onclick={() => (mode === "boost" && e.mode === "boost" ? arreterBoost() : choisirMode(mode))}>{lib}<small>{sousMode(mode)}</small></button>
    {/each}
  </div>
</div>

<style>
  .page { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 14px; }
  /* portrait : une seule colonne (les deux blocs se fondent dans la page), modes en bas ;
     paysage : chaudière, météo et modes à gauche, pièces à droite sur toute la hauteur */
  .gauche, .droite { display: contents; }
  /* seule la liste des pièces rétrécit quand la hauteur manque ; le reste garde sa taille */
  .titre, .tuiles, .meteo, .modes { flex-shrink: 0; }
  .page.paysage { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); grid-template-rows: minmax(0, 1fr) auto; gap: 14px 28px; padding-bottom: 14px; }
  .paysage .gauche, .paysage .droite { display: flex; flex-direction: column; gap: 14px; min-height: 0; }
  /* paysage : modes sur toute la largeur, rangée centrée sous les deux colonnes */
  .paysage .modes { grid-column: 1 / -1; justify-self: center; width: min(760px, 100%); }


  /* chaudière : tuiles à hauteurs fixes (rien ne bouge selon le mode) */
  .tuiles { display: grid; grid-template-columns: repeat(12, 1fr); grid-auto-rows: 70px; gap: 8px; }
  .l4 { grid-column: span 4; } .l3 { grid-column: span 3; } .l7 { grid-column: span 7; }
  .tuile { background: var(--surface); border-radius: 12px; padding: 10px 12px; min-height: 66px; display: flex; flex-direction: column; justify-content: center; gap: 7px; }
  .tuile .k { font-size: 13px; color: var(--muted); display: flex; justify-content: space-between; gap: 6px; white-space: nowrap; }
  .tuile .v { font-size: 24px; line-height: 1.1; }
  .tuile .v small { font-size: 14px; color: var(--muted); font-weight: 400; }
  .tuile.inactive .v { color: var(--dim); }
  .jauge { grid-column: span 5; grid-row: span 3; justify-content: space-between; gap: 0; padding: 10px 12px 12px; }
  .jauge .bas { display: flex; flex-direction: column; align-items: center; gap: 3px; text-align: center; }
  .jauge .bas span { min-height: 1.25em; white-space: nowrap; }
  .jauge .cons { font-size: 16px; color: var(--set); }
  .jauge .ctx { font-size: 13px; color: var(--muted); }
  .jauge.gardefou { background: var(--alert-soft); box-shadow: inset 0 0 0 1px rgba(255, 90, 79, 0.35); justify-content: center; }
  .gf { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; }
  .gf-picto { width: 46px; height: 46px; color: var(--alert); margin-bottom: 4px; }
  .gf-titre { color: var(--alert); font-size: 18px; line-height: 1; font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; margin-bottom: 6px; }
  .gf-val { font-size: 40px; line-height: 1; }
  .gf-val small { font-size: 18px; font-weight: 400; margin-left: 3px; }
  .gf-ctx { font-size: 13px; color: var(--alert); margin-top: 6px; }
  .etat { flex-direction: row; align-items: center; justify-content: flex-start; gap: 12px; }
  .etat.perime strong { color: var(--dim); }
  .etat.repos .flamme path, .etat.perime .flamme path { fill: var(--dim); animation: none; }
  .flamme { width: 30px; height: 30px; flex: 0 0 auto; }
  .etat strong { display: block; font-size: 20px; font-weight: 600; }
  .etat span { color: var(--muted); font-size: 14px; }

  /* météo */
  /* « maintenant » prend la place de son contenu, les prévisions se partagent le reste (rien ne déborde du bandeau) */
  .meteo { display: grid; grid-template-columns: auto repeat(4, minmax(0, 1fr)); gap: 8px; background: var(--surface); border-radius: 16px; padding: 10px 12px; align-items: center; margin-bottom: 8px; min-height: 74px; }
  .meteo .now { display: flex; align-items: center; gap: 12px; padding-right: 10px; border-right: 1px solid var(--line); }
  .meteo .now :global(svg) { width: 50px; height: 50px; flex: 0 0 auto; }
  .meteo .now .v { font-size: 30px; line-height: 1; white-space: nowrap; }
  .meteo .now .s { font-size: 13px; color: var(--muted); margin-top: 3px; white-space: nowrap; }
  .meteo .prev { display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 13px; color: var(--muted); min-width: 0; white-space: nowrap; }
  .meteo .prev :global(svg) { width: 32px; height: 32px; }
  .meteo .prev .v { font-size: 17px; color: var(--fg); }
  .meteo.perime .v { color: var(--dim) !important; }
  .meteo.perime :global(svg) { opacity: 0.45; }
  .meteo .vide { grid-column: 1 / -1; font-size: 15px; color: var(--muted); text-align: center; }

  /* pièces : liste défilante au doigt */
  .pieces { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none;
    display: flex; flex-direction: column; gap: 10px; margin: -4px -6px 0; padding: 4px 6px 18px;
    -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 8px, #000 calc(100% - 26px), transparent 100%);
            mask-image: linear-gradient(to bottom, transparent 0, #000 8px, #000 calc(100% - 26px), transparent 100%); }
  .pieces::-webkit-scrollbar { display: none; }
  .aucune { color: var(--muted); font-size: 16px; text-align: center; margin: 30px 0; }

  /* modes */
  .modes { flex: 0 0 auto; display: grid; grid-template-columns: repeat(3, 1fr) 1.3fr; gap: 10px; }
  .modes button { font-size: 19px; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; min-height: 60px; padding: 8px 6px; cursor: pointer; line-height: 1.15; }
  .modes button small { display: block; font-size: 13px; color: inherit; opacity: 0.75; }
  .modes button[aria-pressed="true"] { background: var(--set); color: #08131a; border-color: var(--set); font-weight: 600; }
  .modes button.boost[aria-pressed="true"] { background: var(--heat); border-color: var(--heat); }
  .modes button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
</style>
