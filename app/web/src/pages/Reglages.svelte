<script lang="ts">
  // Page Réglages (PG-03, CFG-01 à 09, maquette specifications/maquettes/reglages.html) : liste des rubriques en trois
  // groupes ; chaque changement est appliqué tout de suite (PATCH /api/reglages). Réseau (CFG-04) et capteur de présence : lecture
  // seule ; sauvegarde par clé USB sur l'écran du coffret (?coffret), par fichier depuis le réseau.
  import { BORNES, type Etat, type PieceAffichee, type Reglages, type Systeme } from "../../../commun/types.ts";
  import {
    appairer, appliquerImport, attendreRedemarrage, changerCode, envoyerArchive, exclurePiece, exporterSauvegarde, exporterSurCle,
    importerDepuisCle, lireAcces, lireCle, lireSauvegarde,
    lireSysteme, modifierReglages, reglagesParDefaut, retirerPiece, revenirAvantImport,
    type EtatAcces, type EtatCle, type EtatSauvegarde, type RefusCode, type ResumeImport,
  } from "../lib/connexion.svelte.ts";
  import { fr, ilYa } from "../lib/format.ts";
  import { temps } from "../lib/meteo.ts";
  import Feuille from "../lib/reglages/Feuille.svelte";
  import Pave from "../lib/reglages/Pave.svelte";

  let { etat: e, maintenant, paysage = false }: { etat: Etat; maintenant: number; paysage?: boolean } = $props();
  let r = $derived(e.reglages);

  type Rubrique = "liste" | "regulation" | "pieces" | "exterieur" | "ecran" | "code" | "reseau" | "stockage" | "sauvegarde";
  let rubrique = $state<Rubrique>("liste");
  // paysage : liste à gauche toujours visible, rubrique à droite (Régulation par défaut)
  let vue = $derived(paysage && rubrique === "liste" ? "regulation" : rubrique);

  // ---- passerelle (nom, adresse, stockage) pour les résumés et les rubriques Système
  let sys = $state<Systeme | null>(null);
  $effect(() => {
    const lire = async () => (sys = await lireSysteme());
    lire();
    const t = setInterval(lire, 30_000);
    return () => clearInterval(t);
  });

  // ---- code d'accès (CFG-06, IHM-08) : relu à l'ouverture de la page et après un changement
  let codeAcces = $state<EtatAcces | null>(null);
  const lireCode = async () => (codeAcces = await lireAcces());
  $effect(() => { lireCode(); });
  const dateCourte = (ms: number) => new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

  // ---- sauvegarde (CFG-07, EXP-06) : code demandé à chaque export / import / retour, même sur le coffret
  let sauv = $state<EtatSauvegarde | null>(null);
  const lireSauv = async () => (sauv = await lireSauvegarde());
  $effect(() => { lireSauv(); });
  let sansHistorique = $state(false);
  // Écran du coffret (kiosk ?coffret) : l'archive passe par une clé USB branchée sur le Pi, relue toutes les 4 s.
  const COFFRET = new URLSearchParams(location.search).has("coffret");
  let cle = $state<{ cle: EtatCle | null } | { erreur: string } | null>(null);
  let nomCle = $state("");
  const lireCleUsb = async () => (cle = await lireCle());
  $effect(() => {
    if (!COFFRET || vue !== "sauvegarde") return;
    lireCleUsb();
    const t = setInterval(lireCleUsb, 4000);
    return () => clearInterval(t);
  });
  let cleBranchee = $derived(!!cle && "cle" in cle && !!cle.cle);
  let archive = $state<File | null>(null);
  let resume = $state<ResumeImport | null>(null);
  let choixFichier = $state<HTMLInputElement>();
  const refus = (r: RefusCode) => r.attente ? `Trop d'essais · réessayer dans ${r.attente} s` : r.restants !== undefined ? `Code incorrect · encore ${r.restants} essai${r.restants > 1 ? "s" : ""}` : r.erreur;
  async function validerCodeSauvegarde() {
    if (!feuille || feuille.type !== "codeSauvegarde") return;
    const quoi = feuille.quoi, code = saisie;
    saisie = "";
    if (quoi === "export") {
      feuille = { type: "codeSauvegarde", quoi, attente: true };
      const r = COFFRET ? await exporterSurCle(code, !sansHistorique) : await exporterSauvegarde(code, !sansHistorique);
      if ("erreur" in r) { feuille = { type: "codeSauvegarde", quoi, erreur: refus(r) }; return; }
      fermer();
      annoncer(COFFRET ? `${r.nom} écrit sur la clé · elle peut être retirée` : `${r.nom} téléchargé`);
      lireSauv();
      if (COFFRET) lireCleUsb();
    } else if (quoi === "importCle" && nomCle) {
      feuille = { type: "codeSauvegarde", quoi, attente: true };
      const r = await importerDepuisCle(code, nomCle);
      if ("erreur" in r) { feuille = { type: "codeSauvegarde", quoi, erreur: refus(r) }; return; }
      resume = r;
      feuille = { type: "verifiee" };
    } else if (quoi === "import" && archive) {
      feuille = { type: "codeSauvegarde", quoi, attente: true };
      const r = await envoyerArchive(archive, code);
      if ("erreur" in r) { feuille = { type: "codeSauvegarde", quoi, erreur: refus(r) }; return; }
      resume = r;
      feuille = { type: "verifiee" };
    } else if (quoi === "revenir") {
      const r = await revenirAvantImport(code);
      if ("erreur" in r) { feuille = { type: "codeSauvegarde", quoi, erreur: refus(r) }; return; }
      redemarrer("Retour à l'état d'avant l'import");
    }
  }
  async function remplacer() {
    if (!resume) return;
    const r = await appliquerImport(resume.jeton);
    if ("erreur" in r) { fermer(); annoncer(r.erreur, true); return; }
    redemarrer("Import de l'archive");
  }
  async function redemarrer(titre: string) {
    feuille = { type: "redemarrage", titre, etat: "encours" };
    const ok = await attendreRedemarrage();
    if (!ok) { feuille = { type: "redemarrage", titre, etat: "echec" }; return; }
    fermer();
    resume = null; archive = null;
    annoncer(titre === "Import de l'archive" ? "Archive importée" : "État d'avant l'import restauré");
    lireSauv(); lireCode();
  }
  const dateLongue = (ms: number) => new Date(ms).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const mo = (o: number) => `${fr(o / 1024 ** 2, 1)} Mo`;

  // ---- message bref
  let toast = $state<{ txt: string; warn: boolean } | null>(null);
  let minuterieToast: ReturnType<typeof setTimeout>;
  function annoncer(txt: string, warn = false) {
    toast = { txt, warn };
    clearTimeout(minuterieToast);
    minuterieToast = setTimeout(() => (toast = null), 2200);
  }
  async function enregistrer(partiel: Record<string, unknown>, txt = "Enregistré") {
    const erreur = await modifierReglages(partiel);
    annoncer(erreur ?? txt, !!erreur);
    return !erreur;
  }

  // ---- réglages numériques (− / +)
  type Num = keyof typeof BORNES;
  const UNITES: Record<Num, [string, number]> = {
    consigneRepli: ["°C", 1], horsGel: ["°C", 1], boostMin: ["min", 0], muetteMin: ["min", 0], deficitMin: ["°C", 1], deficitMax: ["°C", 1], veilleMin: ["min", 0],
  };
  function pas(k: Num, sens: 1 | -1) {
    const b = BORNES[k], v = Math.round((r[k] + sens * b.pas) * 10) / 10;
    if (v >= b.min && v <= b.max) enregistrer({ [k]: v });
  }

  // ---- résumés de la liste
  let exclues = $derived(e.pieces.filter((p) => p.exclue).length);
  let muettes = $derived(e.pieces.filter((p) => p.muette && !p.exclue).length);
  const coord = (lat: number, lon: number) => `${fr(Math.abs(lat), 2)} ${lat < 0 ? "S" : "N"}, ${fr(Math.abs(lon), 2)} ${lon < 0 ? "O" : "E"}`;
  let position = $derived(r.latitude === null || r.longitude === null ? null : r.lieu ?? coord(r.latitude, r.longitude));
  const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const duree = (ms: number) => { const j = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000); return j ? `${j} j ${h} h` : h ? `${h} h ${m} min` : `${m} min`; };
  const go = (o: number) => `${fr(o / 1024 ** 3, 1)} Go`;
  let GROUPES = $derived([
    { groupe: "Chauffage", items: [
      { id: "regulation", nom: "Régulation", res: `repli ${fr(r.consigneRepli)} °C · hors gel ${fr(r.horsGel)} °C · boost ${r.boostMin} min` },
      { id: "pieces", nom: "Pièces Matter", res: `${e.pieces.length} tado · ${pluriel(exclues, "exclue")} · ${pluriel(muettes, "muette")}` },
      { id: "exterieur", nom: "Extérieur", res: r.meteoActive ? `Open-Meteo · ${position ?? "position à régler"}` : "Open-Meteo désactivé" },
    ] },
    { groupe: "Coffret", items: [
      { id: "ecran", nom: "Écran", res: `veille après ${r.veilleMin} min` },
      { id: "code", nom: "Code d'accès", res: !codeAcces ? "…" : codeAcces.codeDefini ? `${codeAcces.longueur} chiffres · modifié le ${dateCourte(codeAcces.modifie!)}` : "aucun code : actions depuis le réseau refusées" },
    ] },
    { groupe: "Système", items: [
      { id: "reseau", nom: "Réseau", res: sys ? `${sys.adresses[0] ?? "—"} · ${sys.hote}` : "…" },
      { id: "stockage", nom: "Stockage", res: sys?.stockage ? `${go(sys.stockage.libre)} libres` : "…" },
      { id: "sauvegarde", nom: "Sauvegarde", res: `dernier export : ${sauv?.dernierExport ? dateCourte(sauv.dernierExport) : "jamais"}` },
    ] },
  ] as { groupe: string; items: { id: Rubrique; nom: string; res: string }[] }[]);

  // ---- feuilles
  type Feuilles =
    | { type: "piece"; id: string }
    | { type: "retirer"; id: string }
    | { type: "code" }
    | { type: "appairage"; etat: "encours" | "echec"; erreur?: string }
    | { type: "nommer"; id: string; choix: string }
    | { type: "coord"; quoi: "latitude" | "longitude" }
    | { type: "codeSauvegarde"; quoi: "export" | "import" | "importCle" | "revenir"; erreur?: string; attente?: boolean }
    | { type: "verifiee" }
    | { type: "redemarrage"; titre: string; etat: "encours" | "echec" }
    | { type: "nouveauCode" }
    | { type: "confirmerCode"; premier: string; erreur?: string };
  let feuille = $state<Feuilles | null>(null);
  let saisie = $state("");
  let saisieNom = $state("");
  const fermer = () => { feuille = null; saisie = ""; };

  // ---- pièces : détail, nom, retrait, appairage (CFG-05)
  let matter = $derived(e.liens.pieces === "matter");
  let idOuvert = $derived(feuille && "id" in feuille ? feuille.id : null);
  let pieceOuverte = $derived(idOuvert === null ? undefined : e.pieces.find((p) => p.id === idOuvert));
  const NOMS = ["Bureau", "Couloir", "Salon", "Cuisine", "Chambre 1", "Chambre 2", "Chambre 3", "Salle de bain", "Entrée"];
  let propositions = $derived(NOMS.filter((n) => !e.pieces.some((p) => p.nom === n)));
  const PILE = { ok: "correcte", faible: "faible", critique: "à changer" } as const;
  async function renommer(id: string, nom: string) {
    if (await enregistrer({ noms: { [id]: nom } }, `Pièce renommée ${nom}`)) fermer();
  }
  async function retirer(id: string) {
    const nom = e.pieces.find((p) => p.id === id)?.nom ?? id;
    const erreur = await retirerPiece(id);
    fermer();
    annoncer(erreur ?? `${nom} retirée`, !!erreur);
  }
  async function lancerAppairage() {
    const code = saisie;
    feuille = { type: "appairage", etat: "encours" };
    const res = await appairer(code);
    if ("erreur" in res) feuille = { type: "appairage", etat: "echec", erreur: res.erreur };
    else { saisieNom = ""; feuille = { type: "nommer", id: res.id, choix: propositions[0] ?? "" }; }
  }
  const formatCode = (v: string) => v.replace(/^(\d{4})(\d{1,3})?(\d{1,4})?$/, (_m, a, b, c) => [a, b, c].filter(Boolean).join("-"));
  async function basculer(p: PieceAffichee) {
    const erreur = await exclurePiece(p.id, !p.exclue);
    annoncer(erreur ?? `${p.nom} ${p.exclue ? "prise en compte" : "exclue du calcul"}`, !!erreur);
  }

  // ---- extérieur : recherche d'adresse (Base Adresse Nationale) et coordonnées (CFG-03)
  let recherche = $state("");
  let resultats = $state<{ label: string; lieu: string; lat: number; lon: number }[] | null>(null);
  let minuterieRecherche: ReturnType<typeof setTimeout>;
  // recherche relancée 300 ms après la dernière frappe
  $effect(() => {
    const q = recherche.trim();
    clearTimeout(minuterieRecherche);
    if (q.length < 3) { resultats = null; return; }
    minuterieRecherche = setTimeout(async () => {
      try {
        const rep = await fetch(`https://api-adresse.data.gouv.fr/search/?${new URLSearchParams({ q, limit: "4" })}`);
        const j = await rep.json() as { features: { properties: { label: string; postcode?: string; city?: string }; geometry: { coordinates: [number, number] } }[] };
        resultats = j.features.map((f) => ({
          label: f.properties.label, lieu: [f.properties.postcode, f.properties.city].filter(Boolean).join(" "),
          lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
        }));
      } catch {
        resultats = [];
        annoncer("Recherche d'adresse injoignable", true);
      }
    }, 300);
  });
  async function choisirLieu(x: { lieu: string; lat: number; lon: number }) {
    // seule la commune est gardée, jamais l'adresse tapée ; coordonnées arrondies à 2 décimales par le serveur
    if (await enregistrer({ latitude: x.lat, longitude: x.lon, lieu: x.lieu }, "Coordonnées mises à jour")) { recherche = ""; resultats = null; }
  }
  async function validerCoord() {
    if (!feuille || feuille.type !== "coord") return;
    const quoi = feuille.quoi, v = Number(saisie.replace(",", "."));
    const signe = quoi === "longitude" && (r.longitude ?? 0) < 0 ? -1 : 1;
    if (await enregistrer({ [quoi]: signe * v, lieu: null })) fermer();
  }
  // nouveau code puis confirmation ; seulement depuis l'écran du coffret (le serveur le vérifie aussi)
  async function confirmerCode() {
    if (!feuille || feuille.type !== "confirmerCode") return;
    if (saisie !== feuille.premier) { feuille = { ...feuille, erreur: "Les codes diffèrent" }; saisie = ""; return; }
    const premier = !codeAcces?.codeDefini, erreur = await changerCode(saisie);
    fermer();
    annoncer(erreur ?? (premier ? "Code créé" : "Code changé"), !!erreur);
    lireCode();
  }
  const masque = (v: string) => "•".repeat(v.length);
  const coordValide = (v: string) => /^\d{1,3}(,\d{1,2})?$/.test(v);
  async function ouest(o: boolean) {
    if (r.longitude === null) return;
    await enregistrer({ longitude: (o ? -1 : 1) * Math.abs(r.longitude), lieu: null });
  }
  let meteoLue = $derived(e.meteo.maj === null ? null : { age: ilYa(maintenant - e.meteo.maj), prochaine: Math.max(0, Math.ceil((e.meteo.maj + 15 * 60_000 - maintenant) / 60_000)) });
</script>

{#snippet ico(k: string)}
  {@const I: Record<string, string> = {
    regulation: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z"/><path d="M12 9v8"/>',
    pieces: '<rect x="5" y="3" width="14" height="18" rx="4"/><circle cx="12" cy="11" r="3.5"/><path d="M10 17.5h4"/>',
    exterieur: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    ecran: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    code: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3M12 14.5v2"/>',
    reseau: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
    stockage: '<rect x="3" y="7" width="18" height="10" rx="2.5"/><path d="M7 12h.01M11 12h6"/>',
    sauvegarde: '<path d="M12 3v11M7.5 9.5 12 14l4.5-4.5M4 16.5v3A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-3"/>',
    importer: '<path d="M12 14V3M7.5 7.5 12 3l4.5 4.5M4 16.5v3A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
  }}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{@html I[k]}</svg>
{/snippet}

{#snippet pasNum(k: Num)}
  {@const b = BORNES[k]}
  <div class="pas">
    <button type="button" aria-label="Moins" disabled={r[k] <= b.min} onclick={() => pas(k, -1)}>−</button>
    <output class="num">{k === "deficitMax" ? "+" : ""}{r[k].toFixed(UNITES[k][1]).replace(".", ",").replace("-", "−")}<small>{UNITES[k][0]}</small></output>
    <button type="button" aria-label="Plus" disabled={r[k] >= b.max} onclick={() => pas(k, 1)}>+</button>
  </div>
{/snippet}

{#snippet bascule(on: boolean, lib: string, action: () => void)}
  <button type="button" class="bascule" role="switch" aria-checked={on} aria-label={lib} onclick={action}></button>
{/snippet}

{#snippet ligne(titre: string, aide: string)}
  <div class="lib"><b>{titre}</b>{#if aide}<span>{aide}</span>{/if}</div>
{/snippet}

{#snippet entete(titre: string, ref: string)}
  <div class="entete">
    <button type="button" class="retour" aria-label="Retour aux réglages" onclick={() => (rubrique = "liste")}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
    <h1>{titre}</h1><span class="ref">{ref}</span>
  </div>
{/snippet}

<div class="page" class:paysage>
  {#if paysage || rubrique === "liste"}
  <div class="col-liste">
    <div class="defile liste">
      {#each GROUPES as g}
        <section class="groupe" style:--n={g.items.length}>
          <h2>{g.groupe}</h2>
          <div class="rubriques">
            {#each g.items as it}
              <button type="button" class="rubrique" class:active={paysage && vue === it.id} onclick={() => (rubrique = it.id)}>
                <span class="ico">{@render ico(it.id)}</span>
                <span class="txt"><b>{it.nom}</b><span>{it.res}</span></span>
                <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
            {/each}
          </div>
        </section>
      {/each}
      <p class="pied">{sys ? `${sys.hote} · version ${sys.version} · en marche depuis ${duree(maintenant - sys.demarrageApp)}` : ""}</p>
    </div>
  </div>
  {/if}
  {#if paysage || rubrique !== "liste"}
  <div class="col-rubrique">
  {#if vue === "regulation"}
    {@render entete("Régulation", "CFG-01")}
    <div class="defile">
      <div class="carte"><h3>Garde-fou</h3>
        <div class="ligne">{@render ligne("Consigne de repli", "envoyée quand plus aucun tado ne répond")}{@render pasNum("consigneRepli")}</div>
        <div class="ligne">{@render ligne("Pièce muette après", "sans remontée, la pièce est ignorée")}{@render pasNum("muetteMin")}</div>
      </div>
      <div class="carte"><h3>Modes</h3>
        <div class="ligne">{@render ligne("Hors gel", "pièce la plus froide maintenue à")}{@render pasNum("horsGel")}</div>
        <div class="ligne">{@render ligne("Durée du boost", "puis retour au mode précédent")}{@render pasNum("boostMin")}</div>
      </div>
      <div class="carte"><h3>Ambiance envoyée</h3>
        <div class="ligne">{@render ligne("Retard minimal", "pièce au-dessus de sa consigne")}{@render pasNum("deficitMin")}</div>
        <div class="ligne">{@render ligne("Retard maximal", "au-delà, l'ambiance réelle est envoyée")}{@render pasNum("deficitMax")}</div>
      </div>
      <p class="aide">Ambiance envoyée = consigne − retard de la pièce cible, retard borné entre ces deux valeurs (REG-03).</p>
      <button type="button" class="btn sec plein" onclick={async () => { const err = await reglagesParDefaut(); annoncer(err ?? "Valeurs par défaut rétablies", !!err); }}>Revenir aux valeurs par défaut</button>
    </div>

  {:else if vue === "pieces"}
    {@render entete("Pièces Matter", "CFG-05")}
    <div class="defile">
      <button type="button" class="btn prim plein" disabled={!matter} onclick={() => { saisie = ""; feuille = { type: "code" }; }}>{@render ico("plus")}Appairer un tado X</button>
      {#if !matter}<p class="aide">Pièces simulées (SOURCE_PIECES=simulation) : l'appairage et le retrait demandent la source Matter.</p>{/if}
      <div class="carte"><h3>{pluriel(e.pieces.length, "thermostat")} · calcul</h3>
        {#each e.pieces as p (p.id)}
          <div class="ligne piece" class:exclue={p.exclue}>
            <button type="button" class="lib" onclick={() => { saisieNom = ""; feuille = { type: "piece", id: p.id }; }}>
              <b>{p.nom}
                {#if p.id === e.virtuelle.cible && !p.exclue}<span class="tag cible">cible</span>{/if}
                {#if p.muette}<span class="tag muette">muette</span>{/if}
                {#if p.exclue}<span class="tag exclue">exclue</span>{/if}
              </b>
              {#if p.muette}<span class="warn">{p.maj === null ? "jamais reçue" : `muette depuis ${ilYa(maintenant - p.maj).replace("il y a ", "")}`}</span>
              {:else}<span><span class="num">{fr(p.temperature)} °C</span>{#if p.humidite !== null} · {fr(p.humidite, 0)} %{/if} · {ilYa(maintenant - (p.maj ?? maintenant))}</span>{/if}
              {#if p.serie}<span class="serie">n° {p.serie}</span>{/if}
            </button>
            {@render bascule(!p.exclue, "Prise en compte dans le calcul", () => basculer(p))}
          </div>
        {:else}
          <p class="aide vide">Aucun thermostat appairé.</p>
        {/each}
      </div>
      <p class="aide">Interrupteur : pièce <b>prise en compte</b> dans le calcul. Une pièce exclue reste affichée et historisée ; toutes exclues = garde-fou. Toucher un nom pour le détail, le renommer ou retirer le thermostat.</p>
    </div>

  {:else if vue === "exterieur"}
    {@render entete("Extérieur", "CFG-03")}
    <div class="defile">
      <div class="carte">
        <div class="ligne">{@render ligne("Météo Open-Meteo", "température, temps et prévision, toutes les 15 min")}{@render bascule(r.meteoActive, "Activer Open-Meteo", () => enregistrer({ meteoActive: !r.meteoActive }, r.meteoActive ? "Open-Meteo désactivé" : "Open-Meteo activé"))}</div>
      </div>
      {#if r.meteoActive}
        <div class="carte"><h3>Emplacement</h3>
          <div class="recherche">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" /><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
            <input type="search" autocomplete="off" placeholder="Rechercher une adresse ou une commune" bind:value={recherche} />
          </div>
          {#if resultats}
            <div class="resultats">
              {#each resultats as x}
                <button type="button" onclick={() => choisirLieu(x)}><b>{x.label}</b><span>{x.lieu} · {coord(Math.round(x.lat * 100) / 100, Math.round(x.lon * 100) / 100)}</span></button>
              {:else}<p>Aucune adresse trouvée.</p>{/each}
            </div>
          {/if}
          <div class="ligne">{@render ligne("Lieu retenu", "")}<span class="val">{r.latitude === null ? "—" : r.lieu ?? "saisie manuelle"}</span></div>
          <div class="ligne">{@render ligne("Latitude", "nord")}<button type="button" class="champ num" onclick={() => { saisie = ""; feuille = { type: "coord", quoi: "latitude" }; }}>{r.latitude === null ? "—" : fr(Math.abs(r.latitude), 2)}</button></div>
          <div class="ligne">{@render ligne("Longitude", "")}
            <div class="coord">
              <div class="segment">
                <button type="button" aria-pressed={(r.longitude ?? 0) >= 0} onclick={() => ouest(false)}>E</button>
                <button type="button" aria-pressed={(r.longitude ?? 0) < 0} onclick={() => ouest(true)}>O</button>
              </div>
              <button type="button" class="champ num" onclick={() => { saisie = ""; feuille = { type: "coord", quoi: "longitude" }; }}>{r.longitude === null ? "—" : fr(Math.abs(r.longitude), 2)}</button>
            </div>
          </div>
        </div>
        <div class="carte"><div class="ligne">
          {@render ligne("Dernière lecture", meteoLue ? `${meteoLue.age} · prochaine dans ${meteoLue.prochaine} min` : e.meteo.erreur ?? "aucune pour l'instant")}
          <span class="val">{#if e.meteo.temperature !== null}<span class="point" class:warn={!!e.meteo.erreur}></span><span class="num">{fr(e.meteo.temperature)} °C</span> · {temps(e.meteo.code).libelle.toLowerCase()}{:else}—{/if}</span>
        </div></div>
        <p class="aide">Choisir une adresse remplit les coordonnées, arrondies à <b>2 décimales</b> (≈ 1 km) ; on peut aussi les saisir à la main. L'adresse tapée part seulement vers la recherche (Base Adresse Nationale) et n'est pas gardée ; ensuite seules les coordonnées arrondies sortent du réseau, vers Open-Meteo.</p>
      {:else}
        <p class="aide">Désactivé : la météo et la prévision disparaissent de l'accueil, l'historique extérieur s'arrête. Rien ne sort du réseau local.</p>
      {/if}
    </div>

  {:else if vue === "ecran"}
    {@render entete("Écran", "CFG-02")}
    <div class="defile">
      <div class="carte"><div class="ligne">{@render ligne("Mise en veille après", "sans toucher ni présence, à toute heure")}{@render pasNum("veilleMin")}</div></div>
      <div class="carte"><h3>Présence</h3>
        <div class="ligne">{@render ligne("Réveil à l'approche", "aucun capteur de présence branché")}<span class="val mute">indisponible</span></div>
      </div>
      <p class="aide">Un tap rallume l'écran <b>sans déclencher d'action</b>. La mise en veille et le capteur de présence (radar LD2410C, CFG-02b) arrivent avec l'installation sur le Pi (lot 6) ; le délai réglé ici est déjà gardé.</p>
    </div>

  {:else if vue === "code"}
    {@render entete("Code d'accès", "CFG-06")}
    <div class="defile">
      <div class="carte">
        <div class="ligne">{@render ligne("Code actuel", codeAcces?.codeDefini ? `modifié le ${dateCourte(codeAcces.modifie!)}` : "les actions depuis le réseau sont refusées")}<span class="val num">{codeAcces?.codeDefini ? "•".repeat(codeAcces.longueur ?? 4) : "aucun"}</span></div>
        <div class="ligne">{@render ligne("Protection", "5 codes faux → attente d'1 min, tentatives au journal")}<span class="val mute">{codeAcces?.bloqueJusqua ? "attente en cours" : ""}</span></div>
      </div>
      {#if codeAcces?.local}
        <button type="button" class="btn prim plein" onclick={() => { saisie = ""; feuille = { type: "nouveauCode" }; }}>{codeAcces.codeDefini ? "Changer le code" : "Créer le code"}</button>
        <p class="aide">Le code protège les actions faites <b>depuis un navigateur du réseau</b> (mode, boost, réglages, exclusion). L'écran du coffret n'en a pas besoin. Saisi une fois par appareil, mémorisé 90 jours ; le changer oblige chaque appareil à le ressaisir.</p>
      {:else}
        <div class="encart">Le code se change <b>uniquement depuis l'écran du coffret</b>.</div>
      {/if}
    </div>

  {:else if vue === "reseau"}
    {@render entete("Réseau", "CFG-04")}
    <div class="defile">
      <div class="carte"><h3>Adresse du coffret</h3>
        {#if sys?.reseau}
          {@const r = sys.reseau}
          <div class="ligne">{@render ligne("Adresse", `${r.interface === "eth0" ? "Ethernet" : r.interface} · ${r.dhcp ? "DHCP" : "fixe"}`)}<span class="val num">{r.adresse ?? "—"}</span></div>
          <div class="ligne">{@render ligne("Masque", "")}<span class="val num">{r.masque ?? "—"}</span></div>
          <div class="ligne">{@render ligne("Passerelle", "")}<span class="val num">{r.passerelle}</span></div>
          <div class="ligne">{@render ligne("DNS", "")}<span class="val num">{r.dns.join(" · ") || "—"}</span></div>
          <div class="ligne">{@render ligne("Adresse MAC", "pour la réservation sur la box")}<span class="val num">{r.mac ?? "—"}</span></div>
        {:else}
          <div class="ligne">{@render ligne("Adresse", "")}<span class="val num">{sys?.adresses.join(" · ") || "—"}</span></div>
        {/if}
        <div class="ligne">{@render ligne("Nom d'hôte", "")}<span class="val">{sys ? sys.hote.replace(/(\.local)?$/, ".local") : "—"}</span></div>
      </div>
      <div class="carte"><h3>Heure</h3>
        <div class="ligne">{@render ligne("Heure du coffret", new Date(maintenant).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }))}<span class="val num">{new Date(maintenant).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span></div>
        <div class="ligne">{@render ligne("Fuseau horaire", "heure d'été automatique")}<span class="val">{sys?.fuseau ?? "—"}</span></div>
        <div class="ligne">{@render ligne("Synchronisation", sys?.ntp?.serveur ?? "")}
          {#if sys?.ntp}<span class="val"><span class="point" class:warn={!sys.ntp.synchronise}></span>{sys.ntp.synchronise ? "à l'heure" : "non synchronisée"}</span>
          {:else}<span class="val mute">—</span>{/if}</div>
      </div>
      <p class="aide">Lecture seule. Pour une adresse qui ne change pas, faire une <b>réservation DHCP</b> sur la box avec l'adresse MAC ci-dessus ; <b>{(sys?.hote ?? "frisquet").replace(/(\.local)?$/, ".local")}</b> reste joignable dans tous les cas. Heure par NTP quand Internet est là ; la chaudière garde sa propre horloge (EXP-02).</p>
    </div>

  {:else if vue === "stockage"}
    {@render entete("Stockage", "CFG-09")}
    <div class="defile">
      <div class="carte"><h3>Support des données</h3>
        {#if sys?.stockage}
          {@const s = sys.stockage}
          {@const util = 1 - s.libre / s.total}
          <div class="support">
            <div class="haut"><b>{s.support ?? "Disque"}</b><span>{go(s.libre)} libres sur {go(s.total)}</span></div>
            <div class="jauge-h"><i style:width="{util * 100}%" style="background:var(--ext)"></i></div>
            <div class="det"><span>données {s.donnees === null ? "—" : `${Math.round(s.donnees / 1024 ** 2)} Mo`}</span><span>{Math.round(util * 100)} % utilisés</span></div>
          </div>
        {:else}<p class="aide vide">Lecture…</p>{/if}
      </div>
      <p class="aide">Le système et les données sont sur le SSD NVMe ; la microSD reste vide dans le Pi, en secours (DON-08).</p>
    </div>

  {:else if vue === "sauvegarde"}
    {@render entete("Sauvegarde", "CFG-07")}
    <div class="defile">
      {#if sauv && !sauv.codeDefini}
        <div class="encart">L'archive contient les <b>clés du réseau Matter</b> : il faut d'abord <b>créer un code d'accès</b> (rubrique Code d'accès, depuis l'écran du coffret).</div>
      {/if}
      <div class="carte"><h3>Exporter</h3>
        <div class="ligne">{@render ligne("Sans historique", sansHistorique ? "archive légère : réglages, code et appairages" : "réglages, code, appairages, historique et journal")}{@render bascule(sansHistorique, "Exporter sans historique", () => (sansHistorique = !sansHistorique))}</div>
        <div class="ligne">{@render ligne("Dernier export", "")}<span class="val mute">{sauv?.dernierExport ? dateLongue(sauv.dernierExport) : "jamais"}</span></div>
      </div>
      {#if COFFRET}
        <div class="carte"><div class="ligne">{@render ligne("Clé USB", cleBranchee ? "branchée sur le Pi · montée seulement pendant l'export ou l'import" : "brancher une clé sur un port USB du Pi")}
          {#if cle && "erreur" in cle}<span class="val alerte">{cle.erreur}</span>
          {:else if cle?.cle}<span class="val"><span class="point"></span>{cle.cle.nom} · {cle.cle.libre === null ? "—" : `${go(cle.cle.libre)} libres`}</span>
          {:else}<span class="val mute"><span class="point off"></span>{cle ? "aucune clé" : "…"}</span>{/if}</div></div>
      {/if}
      <button type="button" class="btn prim plein" disabled={!sauv?.codeDefini || (COFFRET && !cleBranchee)} onclick={() => { saisie = ""; feuille = { type: "codeSauvegarde", quoi: "export" }; }}>{@render ico("sauvegarde")}{COFFRET ? "Exporter sur la clé USB" : "Télécharger l'archive"}</button>
      {#if COFFRET}
        <div class="carte"><h3>Importer depuis la clé</h3>
          {#if cle && "cle" in cle && cle.cle?.archives.length}
            {#each cle.cle.archives as a (a.nom)}
              <div class="ligne">{@render ligne(a.nom, `${mo(a.taille)} · ${dateLongue(a.date)}`)}<button type="button" class="btn sec" disabled={!sauv?.codeDefini} onclick={() => { nomCle = a.nom; saisie = ""; feuille = { type: "codeSauvegarde", quoi: "importCle" }; }}>Importer</button></div>
            {/each}
          {:else}
            <div class="ligne">{@render ligne(cleBranchee ? "Aucune archive sur la clé" : "Pas de clé", "archives .tar.gz à la racine de la clé · vérifiées avant, puis redémarrage de l'app")}</div>
          {/if}
        </div>
      {:else}
        <div class="carte"><h3>Importer</h3>
          <div class="ligne">{@render ligne("Archive depuis cet appareil", "vérifiée avant, puis redémarrage de l'app")}</div>
        </div>
        <input type="file" accept=".gz,.tgz,application/gzip" hidden bind:this={choixFichier}
          onchange={() => { archive = choixFichier?.files?.[0] ?? null; if (choixFichier) choixFichier.value = ""; if (archive) { saisie = ""; feuille = { type: "codeSauvegarde", quoi: "import" }; } }} />
        <button type="button" class="btn sec plein" disabled={!sauv?.codeDefini} onclick={() => choixFichier?.click()}>{@render ico("importer")}Envoyer une archive…</button>
      {/if}
      {#if sauv?.precedent}
        <div class="carte"><div class="ligne">{@render ligne("État avant l'import", `gardé depuis le ${dateLongue(sauv.precedent)}`)}<button type="button" class="btn danger" onclick={() => { saisie = ""; feuille = { type: "codeSauvegarde", quoi: "revenir" }; }}>Revenir</button></div></div>
      {/if}
      <p class="aide">{#if COFFRET}Sur l'écran du coffret, l'archive passe par une <b>clé USB</b> ; depuis un navigateur du réseau, elle se télécharge et s'envoie directement.{:else}L'archive se <b>télécharge</b> et s'<b>envoie</b> depuis ce navigateur ; sur l'écran du coffret, elle passe par une <b>clé USB</b>.{/if} Elle contient les <b>clés du réseau Matter</b> : code demandé à chaque fois, même sur le coffret ; ne jamais la mettre dans git. Aucune sauvegarde automatique.</p>
    </div>
  {/if}
  </div>
  {/if}

  {#if feuille}
    <Feuille {fermer} bloque={(feuille.type === "appairage" && feuille.etat === "encours") || (feuille.type === "redemarrage" && feuille.etat === "encours")}>
      {#if feuille.type === "piece" && pieceOuverte}
        {@const p = pieceOuverte}
        <h2>{p.nom}</h2>
        <div class="verifs">
          <div>Numéro de série<b class="num">{p.serie ?? "non exposé"}</b></div>
          <div>Nœud Matter<b class="num">{p.id}</b></div>
          <div>Dernière remontée<b>{p.maj === null ? "jamais" : ilYa(maintenant - p.maj)}</b></div>
          <div>Température · humidité<b class="num">{fr(p.temperature)} °C · {p.humidite === null ? "—" : `${fr(p.humidite, 0)} %`}</b></div>
          <div>Pile<b>{p.pile ? PILE[p.pile] : "inconnue"}</b></div>
        </div>
        <div class="ligne bord">{@render ligne("Nom de la pièce", "affiché sur l'accueil et l'historique")}</div>
        <div class="chips">
          {#each propositions as n}<button type="button" onclick={() => renommer(p.id, n)}>{n}</button>{/each}
        </div>
        <div class="nom-libre"><input type="text" maxlength="30" placeholder="Autre nom…" bind:value={saisieNom} /><button type="button" class="btn prim" disabled={!saisieNom.trim()} onclick={() => renommer(p.id, saisieNom.trim())}>Renommer</button></div>
        <div class="ligne bord">{@render ligne("Prise en compte", "dans le calcul de la pièce cible")}{@render bascule(!p.exclue, "Prise en compte", () => basculer(p))}</div>
        <div class="boutons">
          <button type="button" class="btn danger" disabled={!matter} onclick={() => (feuille = { type: "retirer", id: p.id })}>Retirer ce tado</button>
          <button type="button" class="btn sec" onclick={fermer}>Fermer</button>
        </div>

      {:else if feuille.type === "retirer" && pieceOuverte}
        {@const id = feuille.id}
        <h2>Retirer {pieceOuverte.nom} ?</h2>
        <p>Le thermostat quitte la passerelle et n'est plus lu. Il reste dans Apple Maison et l'app tado. Son <b>historique est conservé</b>.</p>
        <div class="boutons">
          <button type="button" class="btn sec" onclick={() => (feuille = { type: "piece", id })}>Annuler</button>
          <button type="button" class="btn danger" onclick={() => retirer(id)}>Retirer</button>
        </div>

      {:else if feuille.type === "code"}
        <h2>Appairer un tado X</h2>
        <p>Dans l'app Maison : <b>le thermostat › Réglages › Activer le mode d'appairage</b>, puis saisir le code d'appairage à 11 chiffres (ou le coller : ⌘V).</p>
        <Pave bind:valeur={saisie} max={11} vide="0000-000-0000" format={formatCode} />
        <div class="boutons">
          <button type="button" class="btn sec" onclick={fermer}>Annuler</button>
          <button type="button" class="btn prim" disabled={saisie.length !== 11} onclick={lancerAppairage}>Appairer</button>
        </div>

      {:else if feuille.type === "appairage"}
        <h2>Appairage{feuille.etat === "encours" ? " en cours" : " échoué"}</h2>
        <div class="etapes">
          <div class="etape {feuille.etat === 'encours' ? 'encours' : 'echec'}"><span class="rond"></span>Recherche du thermostat et ajout à la passerelle<small>jusqu'à 2 min</small></div>
        </div>
        {#if feuille.etat === "echec"}
          <div class="encart alerte">{feuille.erreur}. Vérifier que le mode d'appairage est actif dans Maison (il dure quelques minutes), puis recommencer.</div>
          <button type="button" class="btn sec plein" onclick={fermer}>Fermer</button>
        {/if}

      {:else if feuille.type === "nommer"}
        {@const f = feuille}
        <h2>Nommer la pièce</h2>
        {@const ajoute = e.pieces.find((x) => x.id === f.id)}
        <p>Thermostat ajouté{ajoute?.serie ? "" : ` (nœud ${f.id})`}. Choisir un nom, modifiable plus tard.</p>
        {#if ajoute?.serie}<div class="verifs"><div>Numéro de série<b class="num">{ajoute.serie}</b></div><div>Nœud Matter<b class="num">{f.id}</b></div></div>{/if}
        <div class="chips">
          {#each propositions as n}<button type="button" aria-pressed={f.choix === n && !saisieNom} onclick={() => { saisieNom = ""; feuille = { ...f, choix: n }; }}>{n}</button>{/each}
        </div>
        <div class="nom-libre"><input type="text" maxlength="30" placeholder="Autre nom…" bind:value={saisieNom} /></div>
        <button type="button" class="btn prim plein" disabled={!(saisieNom.trim() || f.choix)} onclick={() => renommer(f.id, saisieNom.trim() || f.choix)}>Terminer</button>

      {:else if feuille.type === "codeSauvegarde"}
        {@const f = feuille}
        <h2>{f.quoi === "export" ? "Exporter" : f.quoi === "revenir" ? "Revenir" : "Importer"} : code d'accès</h2>
        <p>L'archive contient les clés du réseau Matter : le code est demandé à chaque fois, même ici.{f.quoi === "import" && archive ? ` Archive : ${archive.name} (${mo(archive.size)}).` : f.quoi === "importCle" ? ` Archive : ${nomCle} (clé USB).` : ""}</p>
        <Pave bind:valeur={saisie} max={6} format={masque} erreur={saisie ? null : f.erreur ?? null} vide={f.attente ? "…" : "—"} />
        <div class="boutons">
          <button type="button" class="btn sec" onclick={fermer}>Annuler</button>
          <button type="button" class="btn prim" disabled={saisie.length < 4 || f.attente} onclick={validerCodeSauvegarde}>Continuer</button>
        </div>

      {:else if feuille.type === "verifiee" && resume}
        {@const m = resume.manifeste}
        <h2>Archive vérifiée</h2>
        <div class="verifs">
          <div class="ok">Fichier<b>{resume.nom} · {mo(resume.taille)}</b></div>
          <div class="ok">Format et version<b>v{m.version} · app {m.app}</b></div>
          <div class="ok">Exportée le<b>{dateLongue(m.date)}</b></div>
          <div class="ok">Contenu<b>{resume.contenu.join(", ")}</b></div>
        </div>
        <div class="encart alerte">Remplace <b>tout l'état actuel</b> ({resume.contenu.join(", ")}{m.historique ? "" : " ; l'historique actuel est remplacé par un historique vide"}), puis redémarre l'app. L'état actuel est gardé pour revenir en arrière.</div>
        <div class="boutons">
          <button type="button" class="btn sec" onclick={() => { fermer(); resume = null; archive = null; }}>Annuler</button>
          <button type="button" class="btn danger" onclick={remplacer}>Remplacer et redémarrer</button>
        </div>

      {:else if feuille.type === "redemarrage"}
        <h2>{feuille.titre}</h2>
        <div class="etapes">
          <div class="etape {feuille.etat === 'encours' ? 'encours' : 'echec'}"><span class="rond"></span>Remplacement des données et redémarrage de l'app</div>
        </div>
        {#if feuille.etat === "echec"}
          <div class="encart alerte">L'app ne répond pas depuis 90 s. Sur le Pi, systemd la relance ; en dev, relancer <b>npm run dev</b>. Le journal dira si le remplacement a eu lieu.</div>
          <button type="button" class="btn sec plein" onclick={fermer}>Fermer</button>
        {/if}

      {:else if feuille.type === "nouveauCode"}
        <h2>Nouveau code</h2>
        <p>4 à 6 chiffres.</p>
        <Pave bind:valeur={saisie} max={6} format={masque} />
        <div class="boutons">
          <button type="button" class="btn sec" onclick={fermer}>Annuler</button>
          <button type="button" class="btn prim" disabled={saisie.length < 4} onclick={() => { const premier = saisie; saisie = ""; feuille = { type: "confirmerCode", premier }; }}>Suivant</button>
        </div>

      {:else if feuille.type === "confirmerCode"}
        <h2>Confirmer le code</h2>
        <p>Saisir à nouveau le nouveau code.</p>
        <Pave bind:valeur={saisie} max={6} format={masque} erreur={saisie ? null : feuille.erreur ?? null} />
        <div class="boutons">
          <button type="button" class="btn sec" onclick={fermer}>Annuler</button>
          <button type="button" class="btn prim" disabled={saisie.length < 4} onclick={confirmerCode}>Valider</button>
        </div>

      {:else if feuille.type === "coord"}
        <h2>{feuille.quoi === "latitude" ? "Latitude" : "Longitude"}</h2>
        <p>Degrés décimaux, arrondis à 2 décimales.{feuille.quoi === "longitude" ? " Est ou ouest se choisit à côté du champ." : ""}</p>
        <Pave bind:valeur={saisie} max={6} extra="," vide={fr(Math.abs((feuille.quoi === "latitude" ? r.latitude : r.longitude) ?? 0), 2)} />
        <div class="boutons">
          <button type="button" class="btn sec" onclick={fermer}>Annuler</button>
          <button type="button" class="btn prim" disabled={!coordValide(saisie)} onclick={validerCoord}>Valider</button>
        </div>
      {/if}
    </Feuille>
  {/if}

  {#if toast}<div class="toast" class:warn={toast.warn}><i></i>{toast.txt}</div>{/if}
</div>

<style>
  .page { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 14px; --ext: #9fb0bf; }
  .col-liste, .col-rubrique { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 14px; }
  .page.paysage { display: grid; grid-template-columns: 440px minmax(0, 1fr); gap: 28px; }
  .paysage .retour { display: none; }
  .paysage .rubrique .chev { visibility: hidden; }
  .rubrique.active { background: var(--surface-2); box-shadow: inset 3px 0 0 var(--set); }
  .defile { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: none; touch-action: pan-y; display: flex; flex-direction: column; gap: 14px; padding-bottom: 14px;
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent 100%); mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent 100%); }
  .defile::-webkit-scrollbar { display: none; }

  /* liste des rubriques */
  .groupe { display: flex; flex-direction: column; gap: 8px; }
  .groupe > h2 { margin: 0 4px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); font-weight: 500; }
  .rubriques { background: var(--surface); border-radius: 16px; overflow: hidden; flex: 1 1 auto; display: flex; flex-direction: column; }
  .liste .groupe { flex: var(--n) 1 auto; }
  .rubrique { width: 100%; display: flex; align-items: center; gap: 16px; padding: 0 18px; flex: 1 1 0; min-height: 98px; background: none; border: 0; text-align: left; cursor: pointer; }
  .rubrique + .rubrique { border-top: 1px solid var(--line); }
  .rubrique .ico { flex: 0 0 auto; width: 50px; height: 50px; border-radius: 14px; background: var(--surface-2); display: grid; place-items: center; color: var(--set); }
  .rubrique .ico :global(svg) { width: 26px; height: 26px; }
  .rubrique .txt { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
  .rubrique .txt b { font-size: 20px; font-weight: 500; }
  .rubrique .txt span { font-size: 15px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chev { flex: 0 0 auto; width: 22px; height: 22px; color: var(--dim); }
  .pied { margin: 0; text-align: center; font-size: 13px; color: var(--dim); }

  /* en-tête d'une rubrique */
  .entete { display: flex; align-items: center; gap: 12px; min-height: 48px; }
  .retour { width: 48px; height: 48px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); display: grid; place-items: center; cursor: pointer; flex: 0 0 auto; }
  .retour svg { width: 22px; height: 22px; }
  .entete h1 { margin: 0; font-family: var(--font-display); font-size: 24px; font-weight: 600; flex: 1 1 auto; }
  .entete .ref { font-size: 13px; color: var(--dim); }

  /* cartes */
  .carte { background: var(--surface); border-radius: 16px; padding: 4px 18px; display: flex; flex-direction: column; }
  .carte > h3 { margin: 12px 0 2px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); font-weight: 500; }
  .ligne { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 84px; padding: 10px 0; }
  .ligne + .ligne { border-top: 1px solid var(--line); }
  .ligne.bord { border-top: 1px solid var(--line); min-height: 64px; }
  .lib { display: flex; flex-direction: column; gap: 4px; min-width: 0; text-align: left; }
  .lib b { font-size: 19px; font-weight: 500; display: flex; align-items: center; gap: 10px; white-space: nowrap; }
  .lib span { font-size: 14px; color: var(--muted); line-height: 1.4; }
  .lib .warn { color: var(--warn); }
  .val { font-size: 19px; text-align: right; white-space: nowrap; }
  .val.mute { color: var(--muted); }
  .val.alerte { color: var(--alert); white-space: normal; font-size: 15px; }
  .aide { font-size: 14px; color: var(--muted); line-height: 1.45; margin: 0 4px; }
  .aide b { color: var(--fg); font-weight: 500; }
  .aide.vide { padding: 16px 0; text-align: center; }
  .encart { border-radius: 14px; background: var(--surface); padding: 16px 18px; font-size: 16px; color: var(--muted); line-height: 1.5; }
  .encart b { color: var(--fg); font-weight: 500; }
  .encart.alerte { background: var(--bg); border: 1px solid rgba(255, 90, 79, 0.45); }

  /* contrôles */
  .pas { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
  .pas button { width: 52px; height: 52px; border-radius: 14px; border: 0; background: var(--surface-2); font-size: 26px; line-height: 1; cursor: pointer; }
  .pas button:disabled { color: var(--dim); cursor: default; }
  .pas output { min-width: 104px; text-align: center; font-size: 24px; }
  .pas output small { font-size: 15px; color: var(--muted); margin-left: 3px; font-weight: 400; }
  .bascule { flex: 0 0 auto; width: 68px; height: 40px; border-radius: 999px; border: 0; background: var(--line); position: relative; cursor: pointer; }
  .bascule::after { content: ""; position: absolute; top: 4px; left: 4px; width: 32px; height: 32px; border-radius: 50%; background: var(--fg); transition: left 0.15s; }
  .bascule[aria-checked="true"] { background: var(--ok); }
  .bascule[aria-checked="true"]::after { left: 32px; }
  .segment { display: flex; gap: 2px; background: var(--surface-2); border-radius: 14px; padding: 4px; flex: 0 0 auto; }
  .segment button { border: 0; background: none; color: var(--muted); border-radius: 10px; min-height: 46px; padding: 0 14px; font-size: 17px; cursor: pointer; }
  .segment button[aria-pressed="true"] { background: var(--set); color: #08131a; font-weight: 600; }
  .champ { min-width: 130px; min-height: 52px; border-radius: 12px; border: 1px solid var(--line); background: var(--bg); padding: 0 14px; font-size: 19px; text-align: right; cursor: pointer; }
  .coord { display: flex; align-items: center; gap: 10px; }
  .btn { min-height: 60px; border-radius: 14px; border: 0; padding: 0 22px; font-size: 19px; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 10px; }
  .btn :global(svg) { width: 22px; height: 22px; }
  .btn.prim { background: var(--set); color: #08131a; font-weight: 600; }
  .btn.sec { background: var(--surface-2); }
  .btn.danger { background: none; color: var(--alert); border: 1px solid rgba(255, 90, 79, 0.5); }
  .btn.plein { width: 100%; }
  .btn:disabled { background: var(--surface-2); color: var(--dim); border-color: transparent; cursor: default; }
  .boutons { display: flex; gap: 10px; }
  .boutons .btn { flex: 1 1 0; }
  .point { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--ok); margin-right: 8px; vertical-align: middle; }
  .point.warn { background: var(--warn); }
  .point.off { background: var(--dim); }
  /* .lib .tag : plus précis que « .lib span » (14 px), sinon l'étiquette grossit (même taille que sur l'accueil) */
  .tag, .lib .tag { font-size: 10px; line-height: normal; letter-spacing: 0.08em; text-transform: uppercase; border-radius: 999px; padding: 1px 6px; border: 1px solid; font-weight: 500; }
  .tag.cible { color: var(--ok); } .tag.muette { color: var(--warn); } .tag.exclue { color: var(--muted); }
  .piece .lib { cursor: pointer; flex: 1 1 auto; background: none; border: 0; padding: 0; }
  .piece.exclue .lib b { color: var(--muted); }
  .lib .serie { font-family: var(--font-mono); font-size: 13px; color: var(--dim); }

  /* recherche d'adresse */
  .recherche { display: flex; align-items: center; gap: 12px; min-height: 60px; border-radius: 14px; background: var(--bg); border: 1px solid var(--line); padding: 0 16px; margin: 8px 0 4px; }
  .recherche:focus-within { border-color: var(--set); }
  .recherche svg { width: 22px; height: 22px; color: var(--muted); flex: 0 0 auto; }
  .recherche input { flex: 1 1 auto; min-width: 0; background: none; border: 0; outline: 0; color: var(--fg); font: inherit; font-size: 19px; user-select: text; }
  .recherche input::placeholder { color: var(--dim); }
  .resultats { display: flex; flex-direction: column; }
  .resultats button { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; min-height: 64px; justify-content: center; padding: 0 16px; border: 0; border-radius: 12px; background: none; text-align: left; cursor: pointer; }
  .resultats button:hover, .resultats button:active { background: var(--surface-2); }
  .resultats button b { font-size: 18px; font-weight: 500; }
  .resultats button span { font-size: 14px; color: var(--muted); }
  .resultats p { margin: 8px 16px; font-size: 15px; color: var(--muted); }

  /* stockage */
  .support { display: flex; flex-direction: column; gap: 12px; padding: 16px 0; }
  .support .haut { display: flex; align-items: center; gap: 14px; }
  .support .haut b { font-size: 19px; font-weight: 500; display: flex; align-items: center; gap: 10px; }
  .support .haut > span { margin-left: auto; font-size: 15px; color: var(--muted); }
  .jauge-h { height: 10px; border-radius: 999px; background: var(--surface-2); overflow: hidden; display: flex; }
  .jauge-h i { display: block; height: 100%; }
  .support .det { font-size: 14px; color: var(--muted); display: flex; justify-content: space-between; }

  /* feuilles */
  .verifs { display: flex; flex-direction: column; gap: 8px; font-size: 16px; }
  .verifs div { display: flex; justify-content: space-between; gap: 12px; color: var(--muted); }
  .verifs div b { color: var(--fg); font-weight: 500; text-align: right; margin-left: auto; }
  .verifs .ok { justify-content: flex-start; }
  .verifs .ok::before { content: "✓"; color: var(--ok); margin-right: 8px; }
  .chips { display: flex; flex-wrap: wrap; gap: 10px; }
  .chips button { min-height: 52px; padding: 0 20px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface-2); font-size: 18px; cursor: pointer; }
  .chips button[aria-pressed="true"] { border-color: var(--set); color: var(--set); }
  .nom-libre { display: flex; gap: 10px; }
  .nom-libre input { flex: 1 1 auto; min-width: 0; min-height: 56px; border-radius: 14px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); padding: 0 16px; font: inherit; font-size: 18px; user-select: text; }
  .nom-libre input:focus { outline: 0; border-color: var(--set); }
  .etapes { display: flex; flex-direction: column; gap: 4px; }
  .etape { display: flex; align-items: center; gap: 14px; min-height: 52px; font-size: 18px; color: var(--dim); }
  .etape .rond { width: 28px; height: 28px; border-radius: 50%; border: 2px solid var(--line); flex: 0 0 auto; }
  .etape.encours { color: var(--fg); }
  .etape.encours .rond { border-color: var(--set); border-top-color: transparent; animation: tourne 0.9s linear infinite; }
  .etape.echec { color: var(--alert); }
  .etape.echec .rond { border-color: var(--alert); background: var(--alert); }
  .etape small { margin-left: auto; font-size: 15px; color: var(--muted); }
  @keyframes tourne { to { transform: rotate(360deg); } }

  /* message bref */
  .toast { position: absolute; left: 50%; top: 78px; transform: translateX(-50%); background: #0a0f13; border: 1px solid var(--line); border-radius: 999px; padding: 12px 22px; font-size: 17px; white-space: nowrap; pointer-events: none; z-index: 9; }
  .toast i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--ok); margin-right: 10px; vertical-align: middle; }
  .toast.warn i { background: var(--warn); }
</style>
