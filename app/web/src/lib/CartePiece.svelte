<script lang="ts">
  import type { PieceAffichee } from "../../../commun/types.ts";
  import { exclurePiece } from "./connexion.svelte.ts";
  import { fr } from "./format.ts";
  let { piece, cible }: { piece: PieceAffichee; cible: boolean } = $props();

  let ecart = $derived(piece.consigne !== null && piece.temperature !== null ? piece.consigne - piece.temperature : 0);
  let largeur = $derived(Math.min(Math.abs(ecart) / 2, 1) * 50);
</script>

<div class="piece" class:muette={piece.muette || piece.exclue}>
  <div>
    <div class="nom">{piece.nom}{#if cible}<span class="tag">cible</span>{/if}{#if piece.exclue}<span class="tag exclue">exclue</span>{/if}
      <button type="button" class="exclure" onclick={() => exclurePiece(piece.id, !piece.exclue)}>{piece.exclue ? "inclure" : "exclure"}</button></div>
    <div class="sous">consigne {fr(piece.consigne)} °C · {fr(piece.humidite, 0)} %{#if piece.muette} · muette{/if}</div>
  </div>
  <div class="t">{fr(piece.temperature)}°</div>
  <div class="ecart">
    <div class="rail">
      <b style:left={ecart > 0 ? `${50 - largeur}%` : "50%"} style:width={`${largeur}%`}
         style:background={ecart > 0 ? "var(--heat)" : "var(--set)"}></b>
      <em></em>
    </div>
    <div class="txt">
      {ecart > 0.05 ? `manque ${fr(ecart)} °C` : ecart < -0.05 ? `+${fr(-ecart)} °C au-dessus` : "à la consigne"}
    </div>
  </div>
</div>

<style>
  .piece { display: grid; grid-template-columns: 1fr 120px 160px; align-items: center; gap: 16px; padding: 14px 18px;
    border-radius: 16px; background: var(--surface); }
  .piece.muette { opacity: 0.45; }
  .nom { font-size: 22px; font-weight: 500; display: flex; align-items: center; gap: 10px; }
  .tag { font-size: 13px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--heat); border: 1px solid var(--heat);
    border-radius: 999px; padding: 2px 8px; }
  .tag.exclue { color: var(--muted); border-color: var(--muted); }
  .exclure { margin-left: auto; font-size: 13px; color: var(--muted); background: none; border: 1px solid var(--line); border-radius: 999px; padding: 2px 10px; cursor: pointer; }
  .sous { font-size: 15px; color: var(--muted); margin-top: 3px; }
  .t { font-family: var(--font-display); font-size: 38px; font-weight: 300; text-align: right; font-variant-numeric: tabular-nums; }
  .ecart { display: flex; flex-direction: column; gap: 6px; }
  .rail { position: relative; height: 8px; border-radius: 4px; background: var(--line); }
  .rail b { position: absolute; top: 0; bottom: 0; border-radius: 4px; }
  .rail em { position: absolute; top: -4px; width: 2px; height: 16px; background: var(--set); left: 50%; }
  .txt { font-size: 15px; color: var(--muted); font-variant-numeric: tabular-nums; }
</style>
