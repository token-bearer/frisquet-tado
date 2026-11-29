// Source de pièces Matter (tado X) — À BRANCHER.
// Reprendre outils/matter/lire_thermostat.mjs (matter.js 0.18, ServerNode + peers) : pour chaque nœud appairé,
// s'abonner (appareils sur pile : ne pas interroger) à thermostat.localTemperature (÷ 100), occupiedHeatingSetpoint (÷ 100)
// et relativeHumidityMeasurement.measuredValue (÷ 100), puis appeler magasin.majPiece(). Lecture seule.
import type { Magasin } from "../magasin.ts";

export async function demarrerMatter(_magasin: Magasin, _stockage: string): Promise<never> {
  throw new Error("Source Matter pas encore branchée (SOURCE_PIECES=matter) : voir serveur/sources/matter.ts");
}
