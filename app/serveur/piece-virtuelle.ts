// Logique « pièce virtuelle » (cahier 2.1 à 2.3) : la chaudière voit une seule pièce.
//  - Auto : pièce cible = la plus en retard (consigne tado − température) parmi les pièces retenues ;
//    consigne envoyée = consigne tado de la cible (REG-04), ambiance = consigne − retard borné (REG-03).
//  - Pièces retenues = non exclues (REG-02b), avec une mesure de moins de « pièce muette après » (REG-05).
//  - Garde-fou : aucune pièce retenue → consigne de repli, ambiance = consigne (GF-01).
//  - Hors gel, Arrêt, Boost : contournent le calcul sans rien écrire dans tado (MOD-02 à 04).
// Fonctions pures : aucune horloge ni état interne, tout passe en paramètre.
import type { Mode, Piece, PieceVirtuelle, Reglages } from "../commun/types.ts";

export interface OptionsCalcul {
  mode: Mode;
  reglages: Reglages;
  maintenant: number;
}

const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const dixieme = (v: number) => Math.round(v * 10) / 10;   // résolution du protocole (int16 ÷ 10)

export const estMuette = (p: Piece, r: Reglages, maintenant: number) => p.maj === null || maintenant - p.maj > r.muetteMin * 60_000;

export function piecesRetenues(pieces: Piece[], r: Reglages, maintenant: number) {
  return pieces.filter((p) => !r.exclues.includes(p.id) && p.temperature !== null && p.consigne !== null && !estMuette(p, r, maintenant));
}

// Ambiance pour une consigne et un retard donnés : retard borné puis arrondi au dixième.
function envoi(consigne: number, retard: number, r: Reglages) {
  const c = dixieme(consigne), d = dixieme(borne(retard, r.deficitMin, r.deficitMax));
  return { consigne: c, deficit: d, ambiance: dixieme(c - d) };
}

export function calculerPieceVirtuelle(pieces: Piece[], o: OptionsCalcul): PieceVirtuelle {
  const r = o.reglages;
  const retenues = piecesRetenues(pieces, r, o.maintenant);
  const base = { piecesRetenues: retenues.length, mode: o.mode };
  const repos = (consigne: number) => ({ ...base, consigne: dixieme(consigne), ambiance: dixieme(consigne), deficit: 0, cible: null, gardeFou: true });

  if (o.mode === "arret") {
    // MOD-03 : jamais de demande de chauffe. Mise en œuvre provisoire (à préciser en P2) : ambiance au-dessus de la
    // consigne de repli, de la borne basse du retard.
    return { ...base, ...envoi(r.consigneRepli, r.deficitMin, r), cible: null, gardeFou: false };
  }

  if (o.mode === "horsgel") {
    // MOD-02 : consigne = température hors gel, ambiance = pièce la plus froide (retard borné comme en Auto).
    if (retenues.length === 0) return repos(r.horsGel);
    const froide = retenues.reduce((a, p) => (p.temperature! < a.temperature! ? p : a));
    return { ...base, ...envoi(r.horsGel, r.horsGel - froide.temperature!, r), cible: froide.id, gardeFou: false };
  }

  // Auto (et base du boost)
  let auto: PieceVirtuelle;
  if (retenues.length === 0) auto = repos(r.consigneRepli);
  else {
    let cible = retenues[0];
    for (const p of retenues) if (p.consigne! - p.temperature! > cible.consigne! - cible.temperature!) cible = p;
    auto = { ...base, ...envoi(cible.consigne!, cible.consigne! - cible.temperature!, r), cible: cible.id, gardeFou: false };
  }
  if (o.mode !== "boost") return auto;

  // MOD-04 : boost = retard maximal sur la consigne du moment (celle de la cible, ou de repli sans pièce).
  return { ...auto, ...envoi(auto.consigne, r.deficitMax, r) };
}

// GF-03 : température hors [0 ; 40] °C ou saut de plus de 5 °C en moins d'1 min → mesure de température ignorée.
// La consigne et l'humidité restent acceptées ; l'horodatage n'avance pas (la pièce peut donc devenir muette).
export const TEMPERATURE_MIN = 0, TEMPERATURE_MAX = 40, SAUT_MAX = 5, SAUT_FENETRE_MS = 60_000;

export function filtrerMesure(precedente: Piece | undefined, nouvelle: Piece): { piece: Piece; rejet?: string } {
  const t = nouvelle.temperature;
  if (t === null) return { piece: nouvelle };
  let rejet: string | undefined;
  if (t < TEMPERATURE_MIN || t > TEMPERATURE_MAX) rejet = `température hors [${TEMPERATURE_MIN} ; ${TEMPERATURE_MAX}] °C`;
  else if (precedente?.temperature != null && precedente.maj !== null && nouvelle.maj !== null
    && nouvelle.maj - precedente.maj <= SAUT_FENETRE_MS && Math.abs(t - precedente.temperature) > SAUT_MAX)
    rejet = `saut de ${Math.abs(t - precedente.temperature).toFixed(1).replace(".", ",")} °C en moins d'1 min`;
  if (!rejet) return { piece: nouvelle };
  return {
    piece: { ...nouvelle, temperature: precedente?.temperature ?? null, maj: precedente?.maj ?? null },
    rejet: `${rejet} (${t.toFixed(2).replace(".", ",")} °C)`,
  };
}
