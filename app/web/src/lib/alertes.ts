// Alertes en cours (IHM-06b, pastille du Journal) : garde-fou actif, lien MQTT avec OFV perdu.
import type { Etat } from "../../../commun/types.ts";

export function alertesEnCours(e: Etat) {
  const r: ("gardefou" | "mqtt")[] = [];
  if (e.virtuelle.gardeFou && e.mode !== "arret") r.push("gardefou");
  if (e.liens.chaudiere === "mqtt" && !e.liens.mqtt) r.push("mqtt");
  return r;
}
