<script lang="ts">
  // Saisie du code depuis le réseau (PG-05, IHM-07 à 09 ; maquette specifications/maquettes/etats.html) : fenêtre du bas
  // avec l'action demandée, points remplis au fil de la saisie, pavé intégré, Valider dès 4 chiffres ; code faux :
  // secousse et essais restants ; au 5ᵉ, pavé grisé 1 min avec compte à rebours ; code juste : l'action est refaite.
  import { onMount } from "svelte";
  import { essayerCode, lireAcces } from "./connexion.svelte.ts";
  import Feuille from "./reglages/Feuille.svelte";

  let { action, resoudre }: { action: string; resoudre: (ok: boolean) => void } = $props();

  let saisie = $state("");
  let message = $state<{ txt: string; type: "" | "erreur" | "bloque" }>({ txt: "", type: "" });
  let secoue = $state(false);
  let bloqueJusqua = $state(0);
  let maintenant = $state(Date.now());
  let codeDefini = $state(true);
  let envoi = $state(false);

  onMount(() => {
    lireAcces().then((a) => {
      if (!a) return;
      codeDefini = a.codeDefini;
      if (a.bloqueJusqua) bloqueJusqua = a.bloqueJusqua;
    });
    const t = setInterval(() => (maintenant = Date.now()), 500);
    return () => clearInterval(t);
  });

  let reste = $derived(Math.max(0, Math.ceil((bloqueJusqua - maintenant) / 1000)));
  let bloque = $derived(reste > 0);
  $effect(() => {
    if (bloque) message = { txt: `Trop d'essais · réessayer dans ${Math.floor(reste / 60)}:${String(reste % 60).padStart(2, "0")}`, type: "bloque" };
    else if (message.type === "bloque") message = { txt: "", type: "" };
  });

  const TOUCHES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
  function toucher(k: string) {
    secoue = false;
    if (k === "⌫") saisie = saisie.slice(0, -1);
    else if (k && saisie.length < 6) saisie += k;
  }

  // clavier physique (Mac) : chiffres, ⌫, Entrée
  $effect(() => {
    const clavier = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || bloque || !codeDefini) return;
      if (/^\d$/.test(e.key)) { toucher(e.key); e.preventDefault(); }
      else if (e.key === "Backspace") { toucher("⌫"); e.preventDefault(); }
      else if (e.key === "Enter" && saisie.length >= 4 && !envoi) { valider(); e.preventDefault(); }
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  });

  async function valider() {
    envoi = true;
    const r = await essayerCode(saisie);
    envoi = false;
    saisie = "";
    if ("ok" in r) { resoudre(true); return; }
    secoue = true;
    if (r.attente) bloqueJusqua = Date.now() + r.attente * 1000;
    else if (r.restants !== undefined) message = { txt: `Code incorrect · encore ${r.restants} essai${r.restants > 1 ? "s" : ""}`, type: "erreur" };
    else message = { txt: r.erreur, type: "erreur" };
  }
</script>

<Feuille fermer={() => resoudre(false)}>
  <h2>Code d'accès</h2>
  {#if codeDefini}
    <p>Pour <b>{action}</b> depuis cet appareil. L'écran du coffret n'en a pas besoin.</p>
    <div class="affiche" class:secoue aria-live="polite">
      {#each Array.from({ length: Math.max(4, saisie.length) }) as _, i}<i class:plein={i < saisie.length || secoue}></i>{/each}
    </div>
    <div class="message {message.type}">{message.txt}</div>
    <div class="pave">
      {#each TOUCHES as k}
        {#if k === "⌫"}
          <button type="button" aria-label="Effacer" disabled={bloque} onclick={() => toucher(k)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11v14H9l-6-7 6-7Z" /><path d="m12.5 9.5 5 5M17.5 9.5l-5 5" /></svg></button>
        {:else}
          <button type="button" class:vide={!k} disabled={bloque} onclick={() => toucher(k)}>{k}</button>
        {/if}
      {/each}
    </div>
    <div class="boutons">
      <button type="button" class="btn sec" onclick={() => resoudre(false)}>Annuler</button>
      <button type="button" class="btn prim" disabled={saisie.length < 4 || bloque || envoi} onclick={valider}>Valider</button>
    </div>
    <div class="memo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></svg>Code mémorisé 90 jours sur cet appareil</div>
  {:else}
    <p>Pour <b>{action}</b> depuis le réseau, il faut un code d'accès. Aucun n'est encore défini : le créer sur <b>l'écran du coffret</b>, dans Réglages › Code d'accès.</p>
    <button type="button" class="btn sec" onclick={() => resoudre(false)}>Fermer</button>
  {/if}
</Feuille>

<style>
  .affiche { min-height: 76px; border-radius: 14px; background: var(--bg); display: flex; align-items: center; justify-content: center; gap: 18px; }
  .affiche i { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--line); }
  .affiche i.plein { background: var(--fg); border-color: var(--fg); }
  .affiche.secoue { animation: secoue 0.35s; }
  .affiche.secoue i.plein { background: var(--alert); border-color: var(--alert); }
  @keyframes secoue { 20%, 60% { transform: translateX(-10px); } 40%, 80% { transform: translateX(10px); } }
  .message { min-height: 26px; text-align: center; font-size: 17px; color: var(--muted); }
  .message.erreur { color: var(--alert); }
  .message.bloque { color: var(--warn); }
  .pave { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .pave button { height: 82px; border-radius: 16px; border: 0; background: var(--surface-2); font-size: 30px; cursor: pointer; font-family: var(--font-num); display: grid; place-items: center; }
  .pave button:disabled { color: var(--dim); cursor: default; }
  .pave button.vide { visibility: hidden; }
  .pave svg { width: 30px; height: 30px; }
  .boutons { display: flex; gap: 10px; }
  .btn { flex: 1 1 0; min-height: 60px; border-radius: 14px; border: 0; padding: 0 22px; font-size: 19px; font-weight: 500; cursor: pointer; }
  .btn.prim { background: var(--set); color: #08131a; font-weight: 600; }
  .btn.sec { background: var(--surface-2); }
  .btn:disabled { background: var(--surface-2); color: var(--dim); cursor: default; }
  .memo { display: flex; align-items: center; gap: 10px; font-size: 15px; color: var(--muted); justify-content: center; }
  .memo svg { width: 18px; height: 18px; }
</style>
