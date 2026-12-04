// Consommations de gaz mois par mois (CON-03) : OFV les lit dans la chaudière toutes les heures (module Connect, année en
// cours et précédente) mais ne les publie pas en MQTT ; on les prend dans son portail (GET /api/dashboard). Lecture seule,
// sans radio : le portail renvoie ce qu'OFV a déjà en mémoire. Le portail garde 4 sessions de 12 h : on en ouvre une, rouverte
// seulement sur 401, pour ne pas évincer celle d'un navigateur. Mot de passe dans app/.env (OFV_PORTAIL_MDP), jamais affiché.
import type { Magasin } from "../magasin.ts";
import type { ConsoGaz } from "../../commun/types.ts";

export const PERIODE_MS = 60 * 60_000;
const DELAI_MS = 10_000;

interface Annee { year?: unknown; month?: unknown; heating?: unknown; hotWater?: unknown }
export type Mois = { periode: string } & ConsoGaz;

const kWh = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

// Réponse de /api/dashboard → mois « AAAA-MM » ; année en cours jusqu'au mois courant (en cours, donc partiel).
// OFV date la lecture avec son horloge ; lue avant sa mise à l'heure, l'année manque (`year: null`) : on prend alors
// l'année et le mois locaux, sauf le 1er janvier où les tableaux peuvent encore être ceux de l'année écoulée.
// Mois tout à zéro (chaudière pas encore en service) : ignoré, pour ne pas fausser moyenne et comparaison.
export function lireMois(dash: unknown, maintenant = Date.now()): Mois[] {
  const b = (dash as { boiler?: { monthlyConsumption?: Annee | null; previousYearConsumption?: Annee | null } } | null)?.boiler;
  const ici = new Date(maintenant), premierJanvier = ici.getMonth() === 0 && ici.getDate() === 1;
  const r: Mois[] = [];
  for (const [a, precedente] of [[b?.monthlyConsumption, false], [b?.previousYearConsumption, true]] as const) {
    if (!a) continue;
    const datee = Number.isInteger(a.year);
    if (!datee && premierJanvier) continue;
    const annee = datee ? Number(a.year) : ici.getFullYear() - (precedente ? 1 : 0);
    const dernier = precedente ? 12 : datee ? Number(a.month) : ici.getMonth() + 1;
    if (!Number.isInteger(dernier) || dernier < 1 || dernier > 12) continue;
    const ch = Array.isArray(a.heating) ? a.heating : [], ecs = Array.isArray(a.hotWater) ? a.hotWater : [];
    for (let m = 1; m <= dernier; m++) {
      const v = { chauffage: kWh(ch[m - 1]), ecs: kWh(ecs[m - 1]) };
      if (v.chauffage || v.ecs) r.push({ periode: `${annee}-${String(m).padStart(2, "0")}`, ...v });
    }
  }
  return r;
}

export function demarrerPortailOfv(magasin: Magasin, url: string, mdp: string, noter: (mois: Mois[]) => void) {
  const racine = url.replace(/\/+$/, "");
  let cookie: string | null = null;
  let etat: "jamais" | "ok" | "erreur" = "jamais";

  const ouvrir = async () => {
    const r = await fetch(`${racine}/login`, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(DELAI_MS),
      headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ password: mdp }),
    });
    const c = r.headers.getSetCookie().map((l) => /^(ofv_session=[0-9a-f]{64})/.exec(l)?.[1]).find(Boolean);
    if (!c) throw new Error(r.status === 429 ? "trop d'essais, portail bloqué 30 s" : r.status === 401 ? "mot de passe refusé" : `connexion : HTTP ${r.status}`);
    cookie = c;
  };
  const tableau = async (): Promise<unknown> => {
    for (let essai = 0; essai < 2; essai++) {
      if (!cookie) await ouvrir();
      const r = await fetch(`${racine}/api/dashboard`, { headers: { cookie: cookie! }, signal: AbortSignal.timeout(DELAI_MS) });
      if (r.status === 401) { cookie = null; continue; }
      if (!r.ok) throw new Error(`tableau de bord : HTTP ${r.status}`);
      return r.json();
    }
    throw new Error("session refusée");
  };

  const lire = async () => {
    try {
      const mois = lireMois(await tableau());
      if (mois.length) noter(mois);
      if (etat !== "ok") magasin.noter({ categorie: "lien", gravite: etat === "erreur" ? "retour" : "info", titre: "Portail OFV : consommations lues",
        detail: `${mois.length} mois de gaz (${racine})` });
      etat = "ok";
    } catch (e) {
      if (etat !== "erreur") magasin.noter({ categorie: "lien", gravite: "warn", titre: "Portail OFV : consommations non lues",
        detail: `${racine} : ${(e as Error).message}, nouvel essai dans 1 h` });
      etat = "erreur";
    }
  };
  void lire();
  return setInterval(lire, PERIODE_MS);
}
