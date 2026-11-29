// Logique « pièce virtuelle » : la chaudière voit une seule pièce dont la consigne est fixe et l'ambiance
// synthétique = consigne − déficit de la pièce la plus froide (par rapport à sa propre consigne tado), borné.
// Garde-fou : aucune pièce n'a remonté de mesure depuis gardeFouMs → ambiance = consigne (chaudière au repos régulé).
import type { Piece, PieceVirtuelle } from "../commun/types.ts";

export interface OptionsCalcul {
  consigne: number;
  maintenant: number;
  gardeFouMs: number;
  deficitMin?: number;   // pièces toutes au-dessus de leur consigne : ambiance au plus consigne + 3
  deficitMax?: number;   // pièce très froide : ambiance au moins consigne − 5
}

const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const dixieme = (v: number) => Math.round(v * 10) / 10;   // résolution du protocole (int16 ÷ 10)

export function calculerPieceVirtuelle(pieces: Piece[], o: OptionsCalcul): PieceVirtuelle {
  const fraiches = pieces.filter(
    (p) => p.temperature !== null && p.consigne !== null && p.maj !== null && o.maintenant - p.maj <= o.gardeFouMs,
  );
  if (fraiches.length === 0) {
    return { ambiance: o.consigne, consigne: o.consigne, deficit: 0, pilote: null, gardeFou: true, piecesFraiches: 0 };
  }
  let pilote = fraiches[0];
  for (const p of fraiches) if (p.consigne! - p.temperature! > pilote.consigne! - pilote.temperature!) pilote = p;
  const deficit = dixieme(borne(pilote.consigne! - pilote.temperature!, o.deficitMin ?? -3, o.deficitMax ?? 5));
  return {
    ambiance: dixieme(o.consigne - deficit),
    consigne: o.consigne,
    deficit,
    pilote: pilote.id,
    gardeFou: false,
    piecesFraiches: fraiches.length,
  };
}
