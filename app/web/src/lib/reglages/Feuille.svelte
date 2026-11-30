<script lang="ts">
  // Feuille en bas d'écran (maquette Réglages) : voile, poignée ; toucher le voile ferme sauf si `bloque`.
  import type { Snippet } from "svelte";
  let { fermer, bloque = false, children }: { fermer: () => void; bloque?: boolean; children: Snippet } = $props();
</script>

<div class="voile" role="presentation" onclick={(e) => { if (e.target === e.currentTarget && !bloque) fermer(); }}>
  <div class="feuille" role="dialog" aria-modal="true">
    <span class="poignee"></span>
    {@render children()}
  </div>
</div>

<style>
  .voile { position: absolute; inset: 0; background: rgba(4, 7, 10, 0.62); display: flex; align-items: flex-end; z-index: 5; }
  .feuille { width: 100%; background: var(--surface); border-radius: 24px 24px 0 0; padding: 14px 28px 28px; display: flex; flex-direction: column; gap: 16px;
    max-height: 92%; overflow-y: auto; scrollbar-width: none; box-shadow: 0 -20px 50px rgba(0, 0, 0, 0.45); }
  /* paysage (iPad horizontal, Mac) : fenêtre centrée plutôt que feuille du bas */
  :global(.ecran.paysage) .voile { align-items: center; justify-content: center; }
  :global(.ecran.paysage) .feuille { width: 640px; border-radius: 24px; max-height: 90%; }
  :global(.ecran.paysage) .poignee { display: none; }
  .poignee { align-self: center; width: 54px; height: 5px; border-radius: 999px; background: var(--line); }
  .feuille :global(h2) { margin: 0; font-family: var(--font-display); font-size: 24px; font-weight: 600; }
  .feuille :global(p) { margin: 0; font-size: 17px; color: var(--muted); line-height: 1.5; }
  .feuille :global(p b) { color: var(--fg); font-weight: 500; }
</style>
