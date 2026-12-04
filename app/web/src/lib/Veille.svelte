<script lang="ts">
  // Veille et alerte de l'écran du coffret (PG-05, IHM-06, IHM-06b ; maquette specifications/maquettes/etats.html).
  // Sans toucher pendant le délai réglé : voile noir atténué 15 s avant (proposition), puis plein. Le tap de réveil est
  // absorbé (aucun bouton dessous n'est actionné). Sur alerte (garde-fou, lien chaudière perdu) : écran rallumé et voile
  // qui pulse (≈ 3,2 s) jusqu'à un tap ou la fin de l'alerte. Voile plein = rétroéclairage du Pi coupé (/api/ecran) ;
  // le tactile reste actif, le tap sur le voile le rallume.
  let { veilleMin, alerte }: { veilleMin: number; alerte: boolean } = $props();

  const retroeclairage = (allume: boolean) =>
    fetch("/api/ecran", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ allume }) }).catch(() => {});

  const PREAVIS_MS = 15_000;
  // dérivé : ne change que si la valeur change (l'état reçu du serveur toutes les quelques secondes ne relance rien)
  let delai = $derived(veilleMin * 60_000);
  let etat = $state<"allume" | "attenue" | "eteint" | "pulse">("allume");
  let acquittee = false;          // alerte déjà vue (tap) : pas de nouvelle pulsation tant qu'elle dure
  let minuteries: ReturnType<typeof setTimeout>[] = [];

  function armer() {
    minuteries.forEach(clearTimeout);
    minuteries = [
      setTimeout(() => { if (etat === "allume") etat = "attenue"; }, Math.max(delai - PREAVIS_MS, 0)),
      setTimeout(() => { if (etat !== "pulse") etat = "eteint"; }, delai),
    ];
  }

  // toute activité sur l'écran relance le compte à rebours
  $effect(() => {
    void delai;
    const activite = () => { if (etat === "allume") armer(); };
    window.addEventListener("pointerdown", activite, true);
    window.addEventListener("keydown", activite, true);
    armer();
    return () => {
      minuteries.forEach(clearTimeout);
      window.removeEventListener("pointerdown", activite, true);
      window.removeEventListener("keydown", activite, true);
    };
  });

  // rétroéclairage coupé seulement en veille pleine ; rallumé dès qu'on en sort (tap ou alerte)
  let coupe = false;
  $effect(() => {
    const doitCouper = etat === "eteint";
    if (doitCouper !== coupe) { coupe = doitCouper; retroeclairage(!doitCouper); }
  });

  // début d'alerte : réveil et pulsation ; fin d'alerte : retour à la normale
  $effect(() => {
    if (alerte && !acquittee) etat = "pulse";
    if (!alerte) {
      acquittee = false;
      if (etat === "pulse") { etat = "allume"; armer(); }
    }
  });

  // au clic (appui et relâché sur le voile) : le voile disparaît après, le bouton dessous ne reçoit rien
  function reveiller(ev: MouseEvent) {
    ev.preventDefault();
    ev.stopPropagation();
    if (etat === "pulse") acquittee = true;
    etat = "allume";
    armer();
  }
</script>

{#if etat !== "allume"}
  <div class="nuit {etat}" role="presentation" onclick={reveiller}>
    {#if etat === "eteint"}<span class="indice">écran éteint · toucher pour rallumer</span>{/if}
  </div>
{/if}

<style>
  .nuit { position: absolute; inset: 0; z-index: 20; background: #000; display: grid; place-items: center; cursor: pointer; transition: opacity 0.6s; }
  .nuit.attenue { opacity: 0.6; }
  .nuit.eteint { opacity: 1; transition: opacity 1.2s; }
  .nuit.pulse { animation: pulse 3.2s ease-in-out infinite; }
  .indice { font-size: 15px; color: #1d252d; letter-spacing: 0.04em; }
  @keyframes pulse { 0%, 100% { opacity: 0; } 50% { opacity: 0.68; } }
  @media (prefers-reduced-motion: reduce) { .nuit.pulse { animation-duration: 6s; } }
</style>
