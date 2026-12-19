// Source de pièces Matter (tado X) : contrôleur matter.js, fabric « frisquet » partagé en multi-admin depuis Maison
// (repris de outils/matter/lire_thermostat.mjs). LECTURE SEULE : aucune écriture d'attribut, aucune commande.
// Les nœuds appairés se reconnectent et s'abonnent au démarrage (appareils sur pile : on ne les interroge pas) ;
// on lit le cache local toutes les 5 s. Une mesure n'est datée « maintenant » que si le nœud est connecté
// (abonnement actif = données à jour) : sinon la pièce devient muette au bout du délai réglé (REG-05).
import type { ServerNode as Controleur } from "@matter/main";
import { rmSync, statSync } from "node:fs";
import { uptime } from "node:os";
import { join } from "node:path";
import type { Magasin } from "../magasin.ts";
import type { Piece } from "../../commun/types.ts";

const ID_CONTROLEUR = "frisquet-controleur";      // sous-dossier du stockage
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
  let pile: Piece["pile"] = null, serie: string | null = null;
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
      if (!(cl in presents)) continue;
      const l = ep.state[cl]?.nodeLabel, sn = ep.state[cl]?.serialNumber;
      if (typeof l === "string" && l.trim()) label = l.trim();
      if (typeof sn === "string" && sn.trim()) serie = sn.trim();
    }
  }
  if (!thermostat) return null;
  return { id: n.id, nom: label || `tado ${n.id}`, temperature, consigne, humidite, pile, serie };
}

// Verrou du stockage (matter.lock + matter.pid) laissé par une coupure de courant : matter.js ne le juge périmé que si
// le PID noté n'existe plus, or après redémarrage ce PID peut être repris par un autre processus (vu le 2026-12-16 :
// « node store unavailable », plus aucune pièce). Un verrou plus ancien que le démarrage de la machine est forcément
// périmé : on le retire. Un seul processus utilise ce stockage (service systemd).
export function retirerVerrouPerime(dossier: string, demarrageMachine: number): boolean {
  const verrou = join(dossier, "matter.lock");
  try {
    if (statSync(verrou).mtimeMs >= demarrageMachine) return false;
  } catch {
    return false;                                  // pas de verrou
  }
  for (const f of ["matter.lock", "matter.pid"]) rmSync(join(dossier, f), { force: true });
  return true;
}

export async function demarrerMatter(magasin: Magasin, stockage: string) {
  process.env.MATTER_PATH_ROOT ??= stockage;      // lu à l'import de matter.js
  process.env.MATTER_LOG_LEVEL ??= "warn";
  let controleur: Controleur;
  try {
    if (retirerVerrouPerime(join(process.env.MATTER_PATH_ROOT ?? stockage, ID_CONTROLEUR), Date.now() - uptime() * 1000))
      magasin.noter({ categorie: "lien", gravite: "warn", titre: "Matter : verrou périmé retiré", detail: "laissé par un arrêt brutal (coupure de courant)" });
    const { ServerNode } = await import("@matter/main");
    // options du contrôleur (comme l'outil) : non couvertes par le typage de ServerNode.create
    const creer = ServerNode.create.bind(ServerNode) as unknown as (o: object) => Promise<Controleur>;
    controleur = await creer({
      id: ID_CONTROLEUR,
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
      const cle = `${p.temperature}|${p.consigne}|${p.humidite}|${p.nom}|${p.pile}|${p.serie}`, avant = vu.get(n.id);
      if (avant && avant.cle === cle && maintenant - avant.envoi < RAFRAICHIR_MS) continue;
      vu.set(n.id, { cle, envoi: maintenant });
      magasin.majPiece({ ...p, maj: maintenant });
    }
  };
  setInterval(lire, LECTURE_MS);

  // CFG-05 : appairage multi-admin (code à 11 chiffres donné par Maison) et retrait d'un nœud. Aucune radio 868 MHz :
  // Matter passe par Thread (2,4 GHz) via l'Apple TV.
  const { Seconds } = await import("@matter/main");
  async function appairer(code: string, origine?: string) {
    const noeud = await controleur.peers.commission({ pairingCode: code, timeout: Seconds(120) }) as unknown as NoeudMatter;
    const p = lireNoeud(noeud);
    if (!p) throw new Error("le nœud appairé n'expose pas de thermostat");
    magasin.majPiece({ ...p, maj: noeud.lifecycle.isConnected && p.temperature !== null ? Date.now() : null });
    magasin.noter({ categorie: "lien", gravite: "info", titre: `tado ajouté · ${noeud.id}`, detail: p.temperature === null ? undefined : `première lecture ${p.temperature.toFixed(1).replace(".", ",")} °C`, origine });
    return p;
  }
  async function retirer(id: string, origine?: string) {
    const noeud = [...controleur.peers].find((n) => n.id === id);
    if (!noeud) throw new Error("nœud inconnu");
    let detail = "retiré du thermostat, historique conservé";
    try {
      await noeud.decommission();      // le thermostat oublie la passerelle
    } catch (e) {
      await noeud.delete();            // injoignable : oublié côté passerelle seulement
      detail = `thermostat injoignable (${(e as Error).message}), oublié côté passerelle ; le retirer aussi dans Maison`;
    }
    vu.delete(id);
    magasin.retirerPiece(id, detail, origine);
  }
  return { fermer: () => controleur.close(), appairer, retirer };
}
