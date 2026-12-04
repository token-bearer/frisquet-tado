<script lang="ts">
  // Page Diagnostic (PG-04, maquette specifications/maquettes/diagnostic.html), lecture seule. Vue État : santé des liens,
  // liaison chaudière (OFV-02), sujets reçus d'OFV (OFV-01), passerelle. Vue Journal (DON-03) : par jour, filtrable.
  import type { Continuite, Etat, Evenement, JourContinuite, Systeme } from "../../../commun/types.ts";
  import { lireContinuite, lireJournal, lireSysteme } from "../lib/connexion.svelte.ts";
  import { alertesEnCours } from "../lib/alertes.ts";
  import { age, fr, heureMin, heureSec, ilYa } from "../lib/format.ts";

  let { etat: e, maintenant, paysage = false }: { etat: Etat; maintenant: number; paysage?: boolean } = $props();

  const MIN = 60_000, JOUR = 86_400_000;
  const CHAUDIERE_PERIMEE = 15 * MIN, METEO_PERIMEE = 60 * MIN;
  let vue = $state<"etat" | "journal">("etat");

  // ---- alertes en cours (pastille de l'onglet Journal)
  let enCours = $derived(alertesEnCours(e));
  let gardeFou = $derived(enCours.includes("gardefou"));
  let alertes = $derived(enCours.length);

  // ---- tuiles de santé
  type Gr = "" | "warn" | "alerte" | "off";
  let tuiles = $derived.by(() => {
    const n = e.pieces.length, frais = e.pieces.filter((p) => !p.muette), matter = e.liens.pieces === "matter";
    const vieille = frais.length ? Math.max(...frais.map((p) => maintenant - (p.maj ?? maintenant))) : null;
    const derniere = Math.max(0, ...e.pieces.map((p) => p.maj ?? 0));
    const tado: [Gr, string, string] = [
      n === 0 || frais.length === 0 ? "alerte" : frais.length < n ? "warn" : "",
      `${frais.length} / ${n} à jour`,
      gardeFou ? `aucune remontée ${derniere ? `depuis ${age(maintenant - derniere)}` : "reçue"} · garde-fou actif`
        : `${matter ? "Thread via Apple TV" : "simulation"}${vieille !== null ? ` · plus ancienne ${ilYa(vieille)}` : ""}`,
    ];
    const c = e.chaudiere, sim = e.liens.chaudiere === "simulation";
    const frais_c = c.maj !== null && maintenant - c.maj < CHAUDIERE_PERIMEE;
    const chaud: [Gr, string, string] = c.maj === null ? ["warn", "Aucune nouvelle", "aucun message reçu d'OFV"]
      : !frais_c ? ["warn", "Pas de nouvelles", `dernier message il y a ${age(maintenant - c.maj)}`]
      : ["", e.liens.ecritureOfv ? "Pilotée" : "Écoute", `${sim ? "simulée · " : ""}dernier message ${ilYa(maintenant - c.maj)}`];
    const mqtt: [Gr, string, string] = sim ? ["off", "Non configuré", "chaudière simulée (MQTT_URL vide)"]
      : e.liens.mqtt ? ["", "Connecté", "broker connecté, abonné aux sujets d'OFV"] : ["alerte", "Déconnecté", "nouvel essai toutes les 5 s"];
    const m = e.meteo, r = e.reglages;
    const meteo: [Gr, string, string] = !r.meteoActive ? ["off", "Désactivée", "réglage Extérieur"]
      : r.latitude === null || r.longitude === null ? ["off", "Non réglée", "position à régler dans Réglages"]
      : m.maj === null ? ["warn", "En attente", m.erreur ?? "première lecture en cours"]
      : maintenant - m.maj > METEO_PERIMEE ? ["warn", "Périmée", `dernière lecture il y a ${age(maintenant - m.maj)}${m.erreur ? ` · ${m.erreur}` : ""}`]
      : ["", "À jour", `lecture ${ilYa(maintenant - m.maj)} · ${fr(m.temperature)} °C`];
    return [
      { ic: "tado", nom: matter ? "tado X · Matter" : "Pièces · simulation", v: tado },
      { ic: "chaud", nom: "Chaudière · OFV", v: chaud },
      { ic: "mqtt", nom: "MQTT", v: mqtt },
      { ic: "meteo", nom: "Météo · Open-Meteo", v: meteo },
    ];
  });

  // ---- liaison chaudière
  let c = $derived(e.chaudiere);
  let chaudFraiche = $derived(c.maj !== null && maintenant - c.maj < CHAUDIERE_PERIMEE);
  let ecart = $derived(c.ambianceZ1 === null ? null : Math.round((e.virtuelle.ambiance - c.ambianceZ1) * 10) / 10);
  const signe = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fr(Math.abs(v))}`;

  // ---- passerelle : relue toutes les 30 s
  let sys = $state<Systeme | null>(null);
  $effect(() => {
    const lire = async () => (sys = await lireSysteme());
    lire();
    const t = setInterval(lire, 30_000);
    return () => clearInterval(t);
  });
  const go = (o: number) => `${fr(o / 1024 ** 3, 1)} Go`;
  const mo = (o: number) => `${Math.round(o / 1024 ** 2)} Mo`;
  const duree = (ms: number) => { const j = Math.floor(ms / JOUR), h = Math.floor((ms % JOUR) / 3_600_000), m = Math.floor((ms % 3_600_000) / MIN); return j ? `${j} j ${h} h` : h ? `${h} h ${m} min` : `${m} min`; };
  const date = (ms: number) => new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

  // ---- fin de P1 : 7 jours d'affilée sans trou, demande calculée et chauffe réelle comparables (relu toutes les 5 min)
  let cont = $state<Continuite | null>(null);
  $effect(() => {
    const lire = async () => (cont = await lireContinuite() ?? cont);
    lire();
    const t = setInterval(lire, 5 * MIN);
    return () => clearInterval(t);
  });
  const etatJour = (j: JourContinuite) => j.creneaux === 0 || j.complets === 0 ? "rien" : j.complets === j.creneaux ? "ok" : "trou";
  const pct = (v: number) => `${Math.round(v * 100)}`;
  let aujourdhui = $derived(cont?.jours.at(-1));
  let accord = $derived.by(() => {
    const a = (cont?.jours.slice(-7) ?? []).flatMap((j) => (j.accord === null ? [] : [j.accord]));
    return a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  });
  const jourCourt = (j: string) => new Date(`${j}T12:00`).toLocaleDateString("fr-FR", { weekday: "narrow" });

  // ---- journal : filtres, groupement par jour, page suivante
  const FILTRES = [["tout", "Tout"], ["alertes", "Alertes"], ["lien", "Liens"], ["mode", "Modes et réglages"], ["acces", "Accès"], ["systeme", "Système"]] as const;
  type Filtre = (typeof FILTRES)[number][0];
  const REQUETE: Record<Filtre, Record<string, string>> = {
    tout: {}, alertes: { gravite: "alerte,warn" }, lien: { categorie: "lien,valeur" }, mode: { categorie: "mode,reglage" },
    acces: { categorie: "acces" }, systeme: { categorie: "systeme" },
  };
  let filtre = $state<Filtre>("tout");
  let evts = $state<Evenement[]>([]);
  let fini = $state(false);
  async function recharger() {
    const r = await lireJournal({ ...REQUETE[filtre], limite: "100" });
    if (r) { evts = r; fini = r.length < 100; }
  }
  async function suite() {
    const dernier = evts.at(-1);
    if (!dernier?.id) return;
    const r = await lireJournal({ ...REQUETE[filtre], limite: "100", avant: String(dernier.id) });
    if (r) { evts = [...evts, ...r]; fini = r.length < 100; }
  }
  // relu au changement de filtre et toutes les 15 s tant que la vue est ouverte (nouveaux événements en tête)
  $effect(() => {
    if (vue !== "journal") return;
    void filtre;
    recharger();
    const t = setInterval(recharger, 15_000);
    return () => clearInterval(t);
  });
  let jours = $derived.by(() => {
    const r: { nom: string; evts: Evenement[] }[] = [];
    const auj = new Date(maintenant).toDateString(), hier = new Date(maintenant - JOUR).toDateString();
    for (const ev of evts) {
      const d = new Date(ev.heure).toDateString();
      const nom = d === auj ? "Aujourd'hui" : d === hier ? "Hier" : new Date(ev.heure).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
      if (r.at(-1)?.nom !== nom) r.push({ nom, evts: [] });
      r.at(-1)!.evts.push(ev);
    }
    return r;
  });

  const I: Record<string, string> = {
    tado: '<rect x="5" y="3" width="14" height="18" rx="4"/><circle cx="12" cy="11" r="3.5"/><path d="M10 17.5h4"/>',
    chaud: '<path d="M12 2.5c1 3.4 5 5.4 5 10A5 5 0 0 1 12 17.5a5 5 0 0 1-5-5c0-2 1-3.3 2-4.4.3 1.6 1.2 2.5 2.2 2.8C11 8.2 11.2 5 12 2.5Z"/><path d="M8.5 21h7"/>',
    mqtt: '<circle cx="6" cy="18" r="2"/><path d="M4 11a9 9 0 0 1 9 9M4 5a15 15 0 0 1 15 15"/>',
    meteo: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    alerte: '<path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4.5M12 17h.01"/>',
    retour: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 10"/>',
    mode: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    acces: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
    systeme: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6v6H9z"/>',
    valeur: '<path d="M4 20 10 4l6 16M7 13h6M17 8l3 3-3 3"/>',
  };
  const icone = (ev: Evenement) => ev.gravite === "alerte" || ev.gravite === "warn" ? "alerte" : ev.gravite === "retour" ? "retour"
    : ev.categorie === "reglage" ? "mode" : ev.categorie === "lien" ? "systeme" : ev.categorie;
  const couleur = (ev: Evenement) => ev.gravite === "alerte" ? "var(--alert)" : ev.gravite === "warn" ? "var(--warn)" : ev.gravite === "retour" ? "var(--ok)" : "var(--muted)";
</script>

{#snippet svg(k: string, cls = "", coul = "currentColor")}
  <svg class={cls} viewBox="0 0 24 24" fill="none" stroke={coul} stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{@html I[k]}</svg>
{/snippet}

<div class="page" class:paysage>
  <div class="vues">
    <button type="button" aria-pressed={vue === "etat"} onclick={() => (vue = "etat")}>État</button>
    <button type="button" aria-pressed={vue === "journal"} onclick={() => (vue = "journal")}>Journal{#if alertes}<span class="compte">{alertes}</span>{/if}</button>
  </div>

  {#if vue === "etat"}
    <div class="defile">
      <div class="tuiles">
        {#each tuiles as t}
          <div class="tuile {t.v[0]}">
            <div class="haut">{@render svg(t.ic)}{t.nom}</div>
            <div class="etat"><span class="point {t.v[0]}"></span>{t.v[1]}</div>
            <div class="detail">{t.v[2]}</div>
          </div>
        {/each}
      </div>

      <div class="cartes"><div class="col">
      <div class="carte"><h3>Liaison chaudière <span>OFV-02</span></h3>
        <div class="kv"><span>Dernier échange radio</span><span>
          {#if c.maj === null}<span class="warn">jamais</span>
          {:else}<span class="num" class:warn={!chaudFraiche}>{heureSec(c.maj)}</span><small>{ilYa(maintenant - c.maj)}</small>{/if}
        </span></div>
        <div class="ecart">
          <div><span>Vue par la chaudière</span><b class="num">{fr(c.ambianceZ1)}<small>°C</small></b></div>
          <div><span>{e.liens.ecritureOfv ? "Envoyée" : "Calculée"}</span><b class="num">{fr(e.virtuelle.ambiance)}<small>°C</small></b></div>
          <div><span>Écart</span><b class="num">{ecart === null ? "—" : signe(ecart)}<small>°C</small></b></div>
        </div>
        <div class="kv"><span>Consigne vue / {e.liens.ecritureOfv ? "envoyée" : "calculée"}</span><span><span class="num">{fr(c.consigneZ1)} °C</span><small>{e.liens.ecritureOfv ? "envoyée" : "calculée"} {fr(e.virtuelle.consigne)}</small></span></div>
        <div class="kv"><span>Écriture vers OFV</span><span>
          {#if e.liens.ecritureOfv}<span class="ok">active</span><small>satellite virtuel</small>
          {:else}<span class="warn">écoute seule</span><small>OFV_ECRITURE=0</small>{/if}
        </span></div>
        <div class="kv"><span>État chaudière</span><span><span>{c.etat ?? "—"}</span><small>zone 1 : {c.modeZ1 ?? "—"}</small></span></div>
      </div>

      <div class="carte"><h3>Fin de l'écoute seule <span>critère P1</span></h3>
        {#if cont && aujourdhui}
          <div class="kv"><span>Jours d'affilée sans trou</span><span><span class="num" class:ok={cont.serie >= 7}>{cont.serie} / 7</span>
            <small>aujourd'hui {aujourdhui.creneaux ? `${pct(aujourdhui.complets / aujourdhui.creneaux)} %` : "—"}</small></span></div>
          <div class="jours">
            {#each cont.jours as j}
              <div class="j {etatJour(j)}" class:encours={j.enCours}
                title="{j.jour} : {j.complets} / {j.creneaux} créneaux de 15 min{j.accord === null ? '' : `, accord ${pct(j.accord)} %`}">
                <i></i><span>{jourCourt(j.jour)}</span><b class="num">{Number(j.jour.slice(8))}</b>
              </div>
            {/each}
          </div>
          <p class="note">Trou : un quart d'heure sans état de la chaudière (OFV muet plus de 15 min) ou avec une pièce muette.</p>
          <div class="kv"><span>Accord demande / chauffe réelle</span><span><span class="num">{accord === null ? "—" : `${pct(accord)} %`}</span><small>7 derniers jours</small></span></div>
        {:else}
          <p class="vide">Lecture en cours…</p>
        {/if}
      </div>

      <div class="carte"><h3>Frisquet Connect <span>CON-02</span></h3>
        <div class="kv"><span>Départ zone 1</span><span><span class="num">{fr(c.departZ1)} °C</span><small>consigne {fr(c.consigneDepartZ1)} °C</small></span></div>
        <div class="kv"><span>Corps de chauffe · fumées</span><span><span class="num">{fr(c.temperatureCDC)} °C</span><small>fumées {fr(c.fumees)} °C</small></span></div>
        <div class="kv"><span>Puissance chauffage · ECS</span><span><span class="num">{fr(c.puissanceChauffage)} kW</span><small>ECS {fr(c.puissanceECS)} kW</small></span></div>
        <div class="kv"><span>Eau chaude</span><span><span class="num">{fr(c.temperatureECS)} °C</span><small>mode {c.modeECS ?? "—"}</small></span></div>
        <div class="kv"><span>Gaz hier (estimé)</span><span><span class="num">{c.gazHierChauffage ?? "—"} kWh</span><small>ECS {c.gazHierECS ?? "—"} kWh</small></span></div>
        <div class="kv"><span>Pression</span><span><span class="num">{fr(c.pression)} bar</span></span></div>
      </div>

      <div class="carte"><h3>Sujets reçus d'OFV <span>OFV-01</span></h3>
        {#each e.ofv as s}
          {@const perime = s.maj !== null && maintenant - s.maj > CHAUDIERE_PERIMEE}
          <div class="sujet" class:jamais={s.maj === null} class:perime>
            <code><i>{s.sujet.includes("/") ? s.sujet.slice(0, s.sujet.lastIndexOf("/") + 1) : ""}</i>{s.sujet.slice(s.sujet.lastIndexOf("/") + 1)}</code>
            <span class="v num">{s.valeur ?? "—"}</span>
            <span class="age">{s.maj === null ? "jamais" : age(maintenant - s.maj)}</span>
          </div>
        {:else}
          <p class="vide">Chaudière simulée : aucun sujet MQTT (MQTT_URL vide).</p>
        {/each}
      </div>

      </div><div class="col">
      <div class="carte"><h3>Passerelle</h3>
        {#if sys}
          <div class="kv"><span>Version</span><span><span class="num">{sys.version}</span><small>{sys.commit ?? "—"}{sys.dateCommit ? ` · ${date(sys.dateCommit)}` : ""}</small></span></div>
          <div class="kv"><span>En marche depuis</span><span><span>{duree(maintenant - sys.demarrageApp)}</span><small>machine : {duree(maintenant - sys.demarrageMachine)}</small></span></div>
          <div class="kv"><span>Processeur</span><span><span class="num">{sys.temperatureCpu === null ? "—" : `${Math.round(sys.temperatureCpu)} °C`}</span><small>charge {sys.charge} %</small></span></div>
          <div class="kv"><span>Mémoire</span><span><span class="num">{go(sys.memoire.totale - sys.memoire.libre)} / {go(sys.memoire.totale)}</span><small>app {mo(sys.memoire.app)}</small></span></div>
          <div class="kv"><span>Stockage</span><span>
            {#if sys.stockage}<span class="num">{Math.round((1 - sys.stockage.libre / sys.stockage.total) * 100)} %</span><small>données {sys.stockage.donnees === null ? "—" : mo(sys.stockage.donnees)}</small>
            {:else}<span>—</span>{/if}
          </span></div>
          <div class="kv"><span>Système</span><span><span>{sys.plateforme}</span></span></div>
        {:else}
          <p class="vide">Lecture…</p>
        {/if}
      </div>
      </div></div>
    </div>
  {:else}
    <div class="defile journal">
      <div class="filtres">
        {#each FILTRES as [k, l]}<button type="button" aria-pressed={filtre === k} onclick={() => (filtre = k)}>{l}</button>{/each}
      </div>
      {#each jours as j}
        <p class="jour">{j.nom}</p>
        <div class="evts">
          {#each j.evts as ev (ev.id)}
            <div class="evt {ev.gravite}">
              <time class="num">{heureMin(ev.heure)}</time>
              {@render svg(icone(ev), "ic", couleur(ev))}
              <div class="txt"><b>{ev.titre}</b>{#if ev.detail || ev.origine}<span>{[ev.detail, ev.origine].filter(Boolean).join(" · ")}</span>{/if}</div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="vide">Aucun événement pour ce filtre.</p>
      {/each}
      {#if !fini}<button type="button" class="plus" onclick={suite}>Plus ancien</button>{/if}
      <p class="fin">Journal conservé 1 an</p>
    </div>
  {/if}
</div>

<style>
  .page { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 14px; }
  .vues { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; background: var(--surface); border-radius: 14px; padding: 4px; flex: 0 0 auto; }
  .vues button { border: 0; background: none; color: var(--muted); border-radius: 10px; min-height: 46px; font-size: 17px; cursor: pointer; }
  .vues button[aria-pressed="true"] { background: var(--set); color: #08131a; font-weight: 600; }
  .compte { display: inline-block; min-width: 22px; margin-left: 8px; padding: 0 6px; border-radius: 999px; background: var(--alert); color: #fff; font-size: 13px; font-weight: 600; line-height: 22px; }

  .defile { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: none; touch-action: pan-y; display: flex; flex-direction: column; gap: 14px; padding-bottom: 14px;
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent 100%); mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent 100%); }
  .defile::-webkit-scrollbar { display: none; }

  .tuiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .cartes, .col { display: flex; flex-direction: column; gap: 14px; }
  /* paysage : tuiles sur une ligne, cartes sur deux colonnes, journal centré */
  .paysage .tuiles { grid-template-columns: repeat(4, 1fr); }
  .paysage .cartes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; gap: 14px; }
  .paysage .vues { width: 560px; align-self: center; }
  .paysage .journal { width: 100%; max-width: 900px; align-self: center; }
  .paysage .journal .filtres { margin: 0; padding: 0; }
  .tuile { background: var(--surface); border-radius: 16px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; min-height: 128px; border: 1px solid transparent; }
  .tuile.warn { border-color: rgba(231, 181, 76, 0.45); }
  .tuile.alerte { border-color: rgba(255, 90, 79, 0.55); }
  .tuile .haut { display: flex; align-items: center; gap: 10px; font-size: 15px; color: var(--muted); }
  .tuile .haut :global(svg) { width: 22px; height: 22px; color: var(--set); }
  .tuile .etat { font-size: 22px; font-weight: 500; display: flex; align-items: center; gap: 10px; }
  .tuile .detail { font-size: 14px; color: var(--muted); line-height: 1.4; }
  .point { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--ok); flex: 0 0 auto; }
  .point.warn { background: var(--warn); } .point.alerte { background: var(--alert); } .point.off { background: var(--dim); }

  .carte { background: var(--surface); border-radius: 16px; padding: 4px 18px 6px; display: flex; flex-direction: column; }
  .carte > h3 { margin: 12px 0 2px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); font-weight: 500; display: flex; justify-content: space-between; }
  .carte > h3 span { letter-spacing: 0; text-transform: none; color: var(--dim); }
  .kv { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 52px; font-size: 17px; }
  .kv + .kv { border-top: 1px solid var(--line); }
  .kv > span:first-child { color: var(--muted); }
  .kv > span:last-child { text-align: right; display: flex; align-items: center; gap: 8px; justify-content: flex-end; }
  .kv small { color: var(--muted); font-size: 14px; }
  .kv .warn { color: var(--warn); } .kv .ok { color: var(--ok); }
  .jours { display: grid; grid-template-columns: repeat(14, minmax(0, 1fr)); gap: 4px; padding: 10px 0 4px; border-top: 1px solid var(--line); }
  .j { display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 12px; color: var(--muted); }
  .j i { width: 100%; height: 10px; border-radius: 3px; background: var(--line); }
  .j.ok i { background: var(--ok); } .j.trou i { background: var(--warn); }
  .j.encours i { opacity: 0.55; }
  .j b { font-size: 13px; font-weight: 500; color: var(--fg); }
  .note { margin: 4px 0 10px; font-size: 13px; color: var(--muted); }
  .ecart { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 10px 0 12px; }
  .ecart div { background: var(--bg); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
  .ecart span { font-size: 13px; color: var(--muted); }
  .ecart b { font-size: 24px; font-weight: 500; }
  .ecart b small { font-size: 14px; color: var(--muted); font-weight: 400; margin-left: 2px; }

  .sujet { display: grid; grid-template-columns: 1fr auto 74px; align-items: center; gap: 12px; min-height: 50px; font-size: 16px; }
  .sujet + .sujet { border-top: 1px solid var(--line); }
  .sujet code { font-family: var(--font-mono); font-size: 14px; color: var(--fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sujet code i { font-style: normal; color: var(--dim); }
  .sujet .v { text-align: right; }
  .sujet .age { text-align: right; font-size: 14px; color: var(--muted); }
  .sujet.jamais code, .sujet.jamais .v { color: var(--dim); }
  .sujet.perime .v, .sujet.perime .age { color: var(--warn); }

  .filtres { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; touch-action: pan-x; margin: 0 -28px; padding: 0 28px; flex: 0 0 auto; }
  .filtres::-webkit-scrollbar { display: none; }
  .filtres button { flex: 0 0 auto; min-height: 46px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface); font-size: 16px; cursor: pointer; white-space: nowrap; }
  .filtres button[aria-pressed="true"] { border-color: var(--set); color: var(--set); background: var(--surface-2); }
  .jour { margin: 4px 4px 0; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  .evts { background: var(--surface); border-radius: 16px; padding: 2px 16px; }
  .evt { display: grid; grid-template-columns: 58px 26px 1fr; gap: 10px; align-items: start; padding: 13px 0; }
  .evt + .evt { border-top: 1px solid var(--line); }
  .evt time { font-size: 16px; color: var(--muted); padding-top: 1px; }
  .evt :global(.ic) { width: 22px; height: 22px; margin-top: 1px; }
  .evt .txt { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .evt .txt b { font-size: 17px; font-weight: 500; }
  .evt .txt span { font-size: 14px; color: var(--muted); }
  .evt.alerte .txt b { color: var(--alert); } .evt.warn .txt b { color: var(--warn); } .evt.retour .txt b { color: var(--ok); }
  .vide { text-align: center; color: var(--muted); font-size: 16px; padding: 20px 0; margin: 0; }
  .plus { align-self: center; min-height: 46px; padding: 0 20px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface); font-size: 16px; cursor: pointer; }
  .fin { text-align: center; color: var(--dim); font-size: 13px; margin: 0; }
</style>
