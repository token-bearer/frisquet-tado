// Liaison MQTT avec OpenFrisquetVisio (Heltec V3) : lit l'état zone 1 / chaudière publié sous <base>/…,
// et publie l'ambiance de la pièce virtuelle sur <base>/z1/temperatureAmbiante/set SEULEMENT si OFV_ECRITURE=1.
// ⚠️ Ces …/set ne servent qu'en satellite virtuel, c'est-à-dire avec ÉMISSION 868 MHz : sur demande explicite uniquement.
import mqtt from "mqtt";
import type { Magasin } from "./magasin.ts";
import type { Chaudiere, PieceVirtuelle } from "../commun/types.ts";

const SUJETS: Record<string, keyof Chaudiere> = {
  "z1/temperatureAmbiante": "ambianceZ1",
  "z1/temperatureConsigne": "consigneZ1",
  "z1/mode": "modeZ1",
  "chaudiere/modeFonctionnement": "modeFonctionnement",
  "chaudiere/temperatureECS": "temperatureECS",
  "chaudiere/temperatureCDC": "temperatureCDC",
  "sondeExterieure/temperatureExterieure": "temperatureExterieure",
};

const valeur = (brut: string) => {
  const n = Number(brut);
  return brut.trim() !== "" && Number.isFinite(n) ? n : brut;
};

export function demarrerOfv(magasin: Magasin, url: string, base: string, ecriture: boolean) {
  const client = mqtt.connect(url, { clientId: `frisquet-app-${process.pid}`, reconnectPeriod: 5_000 });

  client.on("connect", () => {
    console.log(`[ofv] connecté à ${url}, abonnement ${base}/#`);
    magasin.majLiens({ mqtt: true });
    client.subscribe(`${base}/#`);
  });
  client.on("close", () => magasin.majLiens({ mqtt: false }));
  client.on("error", (e) => console.warn(`[ofv] ${e.message}`));

  client.on("message", (sujet, charge) => {
    const cle = SUJETS[sujet.slice(base.length + 1)];
    if (cle) magasin.majChaudiere({ [cle]: valeur(charge.toString()) } as Partial<Chaudiere>);
  });

  magasin.on("virtuelle", (v: PieceVirtuelle) => {
    if (!ecriture) return;
    client.publish(`${base}/z1/temperatureAmbiante/set`, v.ambiance.toFixed(1));
    client.publish(`${base}/z1/temperatureConsigne/set`, v.consigne.toFixed(1));
  });

  return client;
}
