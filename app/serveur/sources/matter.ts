// Source de pièces Matter (tado X) : contrôleur matter.js, fabric « frisquet » partagé en multi-admin depuis Maison
// (repris de outils/matter/lire_thermostat.mjs). LECTURE SEULE : aucune écriture d'attribut, aucune commande.
// Les nœuds appairés se reconnectent et s'abonnent au démarrage (appareils sur pile : on ne les interroge pas) ;
// on lit le cache local toutes les 5 s. Une mesure n'est datée « maintenant » que si le nœud est connecté
// (abonnement actif = données à jour) : sinon la pièce devient muette au bout du délai réglé (REG-05).
import type { Magasin } from "../magasin.ts";
import type { Piece } from "../../commun/types.ts";

const LECTURE_MS = 5_000;
const RAFRAICHIR_MS = 60_000;   // renvoie la mesure même inchangée, pour qu'une pièce stable ne passe pas muette

// Ce qu'on lit d'un nœud (sous-ensemble de ClientNode, pour les tests).
export interface NoeudMatter {
  id: string;
  endpoints: Iterable<{ state: Record<string, Record<string, unknown> | undefined>; behaviors: { supported: Record<string, unknown> } }>;
  lifecycle: { isConnected: boolean };
}

const centiemes = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) / 100 : null);

// tado X : endpoint 1 thermostat (localTemperature, occupiedHeatingSetpoint en 0,01 °C), endpoint 2 humidité (0,01 %).
export function lireNoeud(n: NoeudMatter): Omit<Piece, "maj"> | null {
  let thermostat = false, temperature = null, consigne = null, humidite = null, label = "";
  let pile: Piece["pile"] = null;
  for (const ep of n.endpoints) {
    const presents = ep.behaviors.supported;
    if ("thermostat" in presents) {
      thermostat = true;
      temperature = centiemes(ep.state.thermostat?.localTemperature);
      consigne = centiemes(ep.state.thermostat?.occupiedHeatingSetpoint);
    }
    if ("powerSource" in presents) {
      const niveau = ep.state.powerSource?.batChargeLevel;   // 0 OK, 1 avertissement, 2 critique
      if (typeof niveau === "number") pile = niveau === 0 ? "ok" : niveau === 1 ? "faible" : "critique";
    }
    if ("relativeHumidityMeasurement" in presents) humidite = centiemes(ep.state.relativeHumidityMeasurement?.measuredValue);
    for (const cl of ["basicInformation", "bridgedDeviceBasicInformation"]) {
      const l = ep.state[cl]?.nodeLabel;
      if (cl in presents && typeof l === "string" && l.trim()) label = l.trim();
    }
  }
  if (!thermostat) return null;
  return { id: n.id, nom: label || `tado ${n.id}`, temperature, consigne, humidite, pile };
}

export async function demarrerMatter(magasin: Magasin, stockage: string) {
  process.env.MATTER_PATH_ROOT ??= stockage;      // lu à l'import de matter.js
  process.env.MATTER_LOG_LEVEL ??= "warn";
  let controleur;
  try {
    const { ServerNode } = await import("@matter/main");
    // options du contrôleur (comme l'outil) : non couvertes par le typage de ServerNode.create
    const creer = ServerNode.create.bind(ServerNode) as unknown as (o: object) => Promise<InstanceType<typeof ServerNode>>;
    controleur = await creer({
      id: "frisquet-controleur",
      commissioning: { enabled: false },
      controller: { adminFabricLabel: "frisquet" },
    });
    await controleur.start();
  } catch (e) {
    // pas de pièce → garde-fou après le délai « pièce muette » (GF-01)
    magasin.noter({ categorie: "lien", gravite: "alerte", titre: "Matter : démarrage impossible", detail: (e as Error).message });
    return null;
  }
  const peers = () => [...controleur.peers] as unknown as NoeudMatter[];

  // Pièces connues dès le démarrage (valeurs du cache, non datées → muettes tant que le nœud n'est pas connecté).
  const thermostats = peers().map(lireNoeud).filter((p) => p !== null);
  for (const p of thermostats) magasin.majPiece({ ...p, maj: null });
  magasin.noter({
    categorie: "lien", gravite: thermostats.length ? "info" : "alerte", titre: `Matter : ${thermostats.length} thermostat${thermostats.length > 1 ? "s" : ""} appairé${thermostats.length > 1 ? "s" : ""}`,
    detail: `stockage ${stockage}`,
  });

  const vu = new Map<string, { cle: string; envoi: number }>();
  const lire = () => {
    const maintenant = Date.now();
    for (const n of peers()) {
      if (!n.lifecycle.isConnected) continue;
      const p = lireNoeud(n);
      if (!p || p.temperature === null) continue;
      const cle = `${p.temperature}|${p.consigne}|${p.humidite}|${p.nom}|${p.pile}`, avant = vu.get(n.id);
      if (avant && avant.cle === cle && maintenant - avant.envoi < RAFRAICHIR_MS) continue;
      vu.set(n.id, { cle, envoi: maintenant });
      magasin.majPiece({ ...p, maj: maintenant });
    }
  };
  setInterval(lire, LECTURE_MS);
  return { fermer: () => controleur.close() };
}
