<script lang="ts">
  // Pavé numérique intégré (maquette Réglages) : afficheur + touches ; `extra` = touche en bas à gauche (« , », « . »).
  let { valeur = $bindable(""), max, extra = "", vide = "—", format, erreur = null }: {
    valeur?: string; max: number; extra?: string; vide?: string; format?: (v: string) => string; erreur?: string | null;
  } = $props();
  const TOUCHES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
  function toucher(k: string) {
    if (k === "⌫") valeur = valeur.slice(0, -1);
    else if (valeur.length < max) valeur += k;
  }

  // Depuis un Mac ou un téléphone : chiffres au clavier, ⌫, et collage (⌘V) d'un code copié ailleurs
  // (« 1234-567-8901 » de Maison : seuls les chiffres, et la touche « extra », sont gardés).
  const garder = (t: string) => [...t].filter((c) => /\d/.test(c) || (extra && c === extra) || (extra === "," && c === ".")).map((c) => (c === "." && extra === "," ? "," : c)).join("");
  $effect(() => {
    const clavier = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (/^\d$/.test(e.key) || (extra && e.key === extra)) { toucher(e.key); e.preventDefault(); }
      else if (e.key === "Backspace") { toucher("⌫"); e.preventDefault(); }
    };
    const coller = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const t = garder(e.clipboardData?.getData("text") ?? "");
      if (t) { valeur = t.slice(0, max); e.preventDefault(); }
    };
    window.addEventListener("keydown", clavier);
    window.addEventListener("paste", coller);
    return () => { window.removeEventListener("keydown", clavier); window.removeEventListener("paste", coller); };
  });
</script>

<div class="affiche num" class:erreur={!!erreur}>
  {#if erreur}{erreur}{:else if valeur}{format ? format(valeur) : valeur}{:else}<span class="vide">{vide}</span>{/if}
</div>
<div class="pave">
  {#each TOUCHES as t, i}
    {@const k = i === 9 ? extra : t}
    {#if k === "⌫"}
      <button type="button" aria-label="Effacer" onclick={() => toucher("⌫")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11v14H9l-6-7 6-7Z" /><path d="m12.5 9.5 5 5M17.5 9.5l-5 5" /></svg></button>
    {:else}
      <button type="button" class:vide={!k} onclick={() => toucher(k)}>{k}</button>
    {/if}
  {/each}
</div>

<style>
  .affiche { text-align: center; font-size: 40px; letter-spacing: 0.06em; min-height: 64px; border-radius: 14px; background: var(--bg); display: grid; place-items: center; }
  .affiche .vide { color: var(--dim); }
  .affiche.erreur { color: var(--alert); font-size: 24px; letter-spacing: 0; }
  .pave { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .pave button { height: 78px; border-radius: 16px; border: 0; background: var(--surface-2); font-size: 30px; cursor: pointer; font-family: var(--font-num); display: grid; place-items: center; }
  .pave button.vide { visibility: hidden; }
  .pave svg { width: 30px; height: 30px; }
</style>
