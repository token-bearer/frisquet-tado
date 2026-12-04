// Liaison MQTT avec OpenFrisquetVisio (Heltec V3) : lit l'état zone 1 / chaudière publié sous <base>/… (OFV-01),
// garde chaque sujet reçu avec sa valeur et son heure (Diagnostic), note la perte / le retour du lien au journal,
// et publie l'ambiance de la pièce virtuelle sur <base>/z1/temperatureAmbiante/set SEULEMENT si OFV_ECRITURE=1.
// ⚠️ Ces …/set ne servent qu'en satellite virtuel, c'est-à-dire avec ÉMISSION 868 MHz : sur demande explicite uniquement.
import mqtt from "mqtt";
import type { Magasin } from "./magasin.ts";
import type { Chaudiere, PieceVirtuelle } from "../commun/types.ts";

const SUJETS: Record<string, keyof Chaudiere> = {
  "z1/temperatureAmbiante": "ambianceZ1",
  "z1/temperatureConsigne": "consigneZ1",
  "z1/mode": "modeZ1",
  "chaudiere/etatChaudiere": "etat",
  // module Connect (CON-02)
  "chaudiere/temperatureECS": "temperatureECS",
  "chaudiere/temperatureCDC": "temperatureCDC",
  "z1/temperatureDepart": "departZ1",
  "z1/temperatureConsigneDepart": "consigneDepartZ1",
  "chaudiere/pression": "pression",
  "chaudiere/temperatureFumees": "fumees",
  "chaudiere/puissanceInstantaneeChauffage": "puissanceChauffage",
  "chaudiere/puissanceInstantaneeECS": "puissanceECS",
  "chaudiere/consommationChauffage": "gazHierChauffage",
  "chaudiere/consommationECS": "gazHierECS",
  "chaudiere/modeECS": "modeECS",
  // sonde extérieure Frisquet : absente ici, gardée si la chaudière en publie une
  "sondeExterieure/temperatureExterieure": "temperatureExterieure",
};
const NON_ATTENDUS = new Set(["sondeExterieure/temperatureExterieure"]);

// URL sans mot de passe, pour la console et le journal (visible dans l'interface).
export const urlSansMdp = (url: string) => url.replace(/\/\/([^:@/]+):[^@/]*@/, "//$1:•••@");

// OFV publie « None » pour une grandeur encore inconnue (ex. ECS sans module Connect) : pas de valeur.
const valeur = (brut: string) => {
  if (brut.trim() === "None") return null;
  const n = Number(brut);
  return brut.trim() !== "" && Number.isFinite(n) ? n : brut;
};

// Consommation de la veille (CON-03) : relue par OFV toutes les heures, publiée à chaque lecture. Seuls les messages en
// direct comptent (pas l'état retenu par le broker, d'âge inconnu) : la veille est alors le jour d'avant la réception.
const GAZ_VEILLE: Record<string, "chauffage" | "ecs"> = { "chaudiere/consommationChauffage": "chauffage", "chaudiere/consommationECS": "ecs" };
export type NoterGazVeille = (grandeur: "chauffage" | "ecs", kWh: number, recu: number) => void;

export function demarrerOfv(magasin: Magasin, url: string, base: string, ecriture: boolean, gazVeille?: NoterGazVeille) {
  const affiche = urlSansMdp(url);
  const client = mqtt.connect(url, { clientId: `frisquet-app-${process.pid}`, reconnectPeriod: 5_000 });
  magasin.attendreSujetsOfv(Object.keys(SUJETS).filter((s) => !NON_ATTENDUS.has(s)));   // OFV-01 : « jamais » tant qu'un sujet attendu n'est pas reçu
  let etat: "jamais" | "connecte" | "perdu" = "jamais";

  client.on("connect", () => {
    console.log(`[ofv] connecté à ${affiche}, abonnement ${base}/#`);
    magasin.majLiens({ mqtt: true });
    client.subscribe(`${base}/#`);
    magasin.noter({ categorie: "lien", gravite: etat === "perdu" ? "retour" : "info", titre: etat === "perdu" ? "MQTT rétabli" : "MQTT connecté", detail: `${affiche}, sujets ${base}/#` });
    etat = "connecte";
  });
  client.on("close", () => {
    magasin.majLiens({ mqtt: false });
    if (etat === "connecte") magasin.noter({ categorie: "lien", gravite: "warn", titre: "MQTT perdu", detail: `${affiche}, nouvel essai toutes les 5 s` });
    if (etat === "connecte") etat = "perdu";
  });
  client.on("error", (e) => console.warn(`[ofv] ${e.message}`));

  client.on("message", (sujet, charge, paquet) => {
    const rel = sujet.slice(base.length + 1), texte = charge.toString();
    if (rel.endsWith("/set")) return;                 // commandes vers OFV, pas un état
    magasin.majSujetOfv(rel, texte);
    const cle = SUJETS[rel];
    if (cle) magasin.majChaudiere({ [cle]: valeur(texte) } as Partial<Chaudiere>);
    const v = valeur(texte);
    if (gazVeille && GAZ_VEILLE[rel] && !paquet.retain && typeof v === "number" && v >= 0) gazVeille(GAZ_VEILLE[rel], v, Date.now());
  });

  magasin.on("virtuelle", (v: PieceVirtuelle) => {
    if (!ecriture) return;
    client.publish(`${base}/z1/temperatureAmbiante/set`, v.ambiance.toFixed(1));
    client.publish(`${base}/z1/temperatureConsigne/set`, v.consigne.toFixed(1));
  });

  return client;
}
