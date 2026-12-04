// Source de pièces simulée : les 5 tado X de la maison (valeurs du 18/11), marche aléatoire lente.
// Sans MQTT, simule aussi la vue chaudière (ce qu'OpenFrisquetVisio publierait).
import type { Magasin } from "../magasin.ts";
import type { Piece } from "../../commun/types.ts";

const PIECES: Omit<Piece, "maj">[] = [
  { id: "bureau", nom: "Bureau", temperature: 19.9, consigne: 20, humidite: 59.5 },
  { id: "couloir", nom: "Couloir", temperature: 19.3, consigne: 19, humidite: 55 },
  { id: "chambre1", nom: "Chambre 1", temperature: 18.3, consigne: 20, humidite: 61 },
  { id: "chambre2", nom: "Chambre 2", temperature: 19.1, consigne: 20, humidite: 57 },
  { id: "chambre3", nom: "Chambre 3", temperature: 18.6, consigne: 20, humidite: 58 },
];

export function demarrerSimulationPieces(magasin: Magasin, periodeMs = 20_000) {
  const pieces = PIECES.map((p) => ({ ...p, pile: "ok" as const, maj: Date.now() }));
  pieces.forEach((p) => magasin.majPiece(p));
  return setInterval(() => {
    const chauffe = magasin.instantane().virtuelle.deficit > 0;
    for (const p of pieces) {
      // ±0,02 °C de bruit, +0,01 vers la consigne quand « la chaudière chauffe », −0,005 sinon
      const derive = chauffe ? 0.01 * Math.sign(p.consigne! - p.temperature!) : -0.005;
      p.temperature = Math.round((p.temperature! + derive + (Math.random() - 0.5) * 0.04) * 100) / 100;
      p.maj = Date.now();
      magasin.majPiece({ ...p });
    }
  }, periodeMs);
}

export function simulerChaudiere(magasin: Magasin) {
  const maj = () => {
    const v = magasin.instantane().virtuelle;
    magasin.majChaudiere({
      ambianceZ1: v.ambiance, consigneZ1: v.consigne, modeZ1: "auto",
      etat: v.deficit > 0 ? "Chauffage" : "Veille", temperatureExterieure: 6.2,
      // Connect simulé (CON-02)
      temperatureECS: 55.0, temperatureCDC: v.deficit > 0 ? 62.0 : 35.0, departZ1: v.deficit > 0 ? 45.0 : 25.0,
      consigneDepartZ1: v.deficit > 0 ? 46.0 : 20.0, pression: 1.4, fumees: v.deficit > 0 ? 48.0 : 22.0,
      puissanceChauffage: v.deficit > 0 ? 8.0 : 0, puissanceECS: 0, gazHierChauffage: 38, gazHierECS: 6, modeECS: "Eco",
    });
  };
  maj();
  magasin.on("virtuelle", maj);
  setInterval(maj, 60_000);   // OFV republie l'état à chaque échange radio
}
