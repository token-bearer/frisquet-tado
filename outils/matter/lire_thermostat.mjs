#!/usr/bin/env node
// Test de lecture des thermostats tado X via Matter (multi-admin depuis Apple Home), contrôleur matter.js.
// Le Mac joint les thermostats en IPv6 à travers l'Apple TV (Thread Border Router) : pas de radio Thread locale.
//
// Usage (depuis outils/matter/) :
//   node lire_thermostat.mjs appairer 12345678901   # code donné par Maison > thermostat > « Activer le mode d'appairage »
//   node lire_thermostat.mjs lister [--detail]      # nœuds appairés + clusters par endpoint (+ état complet)
//   node lire_thermostat.mjs suivre                 # valeurs utiles + changements horodatés (Ctrl-C pour quitter)
//
// Données du contrôleur (certificats du fabric, nœuds appairés) : outils/matter/.matter-data/ — NE JAMAIS COMMITTER.
// Lecture seule : le script n'écrit aucun attribut et n'envoie aucune commande au thermostat.

import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
process.env.MATTER_PATH_ROOT ??= path.join(ICI, ".matter-data");
process.env.MATTER_LOG_LEVEL ??= "warn";
const { ServerNode, Seconds } = await import("@matter/main");

// Attributs suivis : [cluster, attribut, conversion]
const T = v => (v == null ? v : (v / 100).toFixed(2) + " °C");    // températures Matter en 0,01 °C
const H = v => (v == null ? v : (v / 100).toFixed(1) + " %");
const SUIVIS = [
    ["basicInformation", "vendorName"], ["basicInformation", "productName"], ["basicInformation", "nodeLabel"],
    ["bridgedDeviceBasicInformation", "nodeLabel"],
    ["thermostat", "localTemperature", T],
    ["thermostat", "occupiedHeatingSetpoint", T],
    ["thermostat", "systemMode"],
    ["thermostat", "thermostatRunningState"],
    ["thermostat", "piHeatingDemand", v => (v == null ? v : v + " %")],
    ["thermostat", "setpointChangeSource"],
    ["temperatureMeasurement", "measuredValue", T],
    ["relativeHumidityMeasurement", "measuredValue", H],
];

const heure = () => new Date().toLocaleTimeString("fr-FR");
const texte = v => (typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));

function* points(controleur) {
    for (const noeud of controleur.peers) {
        for (const ep of noeud.endpoints) {
            const presents = Object.keys(ep.behaviors.supported);
            for (const [cl, at, conv] of SUIVIS) {
                if (!presents.includes(cl)) continue;
                const brut = ep.state[cl]?.[at];
                if (brut === undefined) continue;
                yield [`${noeud.id} ep${ep.number ?? 0} ${cl}.${at}`, conv ? conv(brut) : texte(brut)];
            }
        }
    }
}

const [mode, code] = process.argv.slice(2);
const controleur = await ServerNode.create({
    id: "frisquet-controleur",
    commissioning: { enabled: false },
    controller: { adminFabricLabel: "frisquet" },
});
await controleur.start();

if (mode === "appairer") {
    if (!/^\d{11}(\d{10})?$/.test((code ?? "").replace(/[-\s]/g, ""))) {
        console.error("Code d'appairage manuel attendu (11 chiffres), ex. : node lire_thermostat.mjs appairer 12345678901");
        process.exit(2);
    }
    console.log(`${heure()} appairage en cours (jusqu'à 2 min)…`);
    const noeud = await controleur.peers.commission({ pairingCode: code.replace(/[-\s]/g, ""), timeout: Seconds(120) });
    console.log(`${heure()} appairé : ${noeud.id}`);
    for (const [k, v] of points(controleur)) console.log(`  ${k} = ${v}`);
    await controleur.close();
} else if (mode === "lister") {
    // Avec --detail : état complet (cache local) des clusters métier, pour voir ce que tado expose réellement
    const DETAIL = ["thermostat", "relativeHumidityMeasurement", "temperatureMeasurement", "powerSource", "icdManagement"];
    for (const noeud of controleur.peers) {
        console.log(noeud.id);
        for (const ep of noeud.endpoints) {
            const presents = Object.keys(ep.behaviors.supported);
            console.log(`  ep${ep.number ?? 0} : ${presents.join(", ")}`);
            if (code !== "--detail") continue;
            for (const cl of DETAIL.filter(c => presents.includes(c))) {
                const etat = Object.entries(ep.state[cl] ?? {}).filter(([, v]) => v !== undefined);
                console.log(`    ${cl} : ${etat.map(([k, v]) => `${k}=${texte(v)}`).join("  ")}`);
            }
        }
    }
    await controleur.close();
} else if (mode === "suivre") {
    // Les nœuds appairés se reconnectent et s'abonnent au démarrage ; on compare le cache local toutes les 2 s.
    const vu = new Map();
    console.log(`${heure()} suivi des thermostats appairés (Ctrl-C pour quitter)`);
    setInterval(() => {
        for (const [k, v] of points(controleur)) {
            if (vu.get(k) !== v) {
                console.log(`${heure()}  ${k} : ${vu.has(k) ? vu.get(k) + " → " : ""}${v}`);
                vu.set(k, v);
            }
        }
    }, 2000);
} else {
    console.error("Usage : node lire_thermostat.mjs appairer <code> | lister | suivre");
    await controleur.close();
    process.exit(2);
}
