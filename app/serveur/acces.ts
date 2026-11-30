// Code d'accès depuis le réseau (IHM-07 à 09) : lecture libre, actions protégées. Code de 4 à 6 chiffres haché
// (scrypt + sel), jeton d'appareil aléatoire en cookie 90 jours (seule son empreinte SHA-256 est gardée), attente
// d'1 min après 5 codes faux. L'écran du coffret (localhost) n'a pas besoin du code. Fichier donnees/acces.json.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const DUREE_SESSION = 90 * 86_400_000;
export const ESSAIS = 5;
export const ATTENTE_MS = 60_000;
export const COOKIE = "frisquet_acces";

interface Fichier {
  code: { sel: string; empreinte: string; longueur: number; modifie: number } | null;
  sessions: { empreinte: string; expire: number }[];
}
export interface EtatAcces { codeDefini: boolean; longueur: number | null; modifie: number | null; bloqueJusqua: number | null }
type Noter = (gravite: "info" | "warn", titre: string, origine?: string) => void;

const hacher = (code: string, sel: string) => crypto.scryptSync(code, sel, 32).toString("hex");
const empreinte = (jeton: string) => crypto.createHash("sha256").update(jeton).digest("hex");
export const codeValide = (code: unknown): code is string => typeof code === "string" && /^\d{4,6}$/.test(code);

export class Acces {
  private d: Fichier = { code: null, sessions: [] };
  private faux = 0;
  private bloqueJusqua = 0;

  private readonly fichier: string | null;
  private readonly noter: Noter;
  private readonly horloge: () => number;

  constructor(fichier: string | null, noter: Noter = () => {}, horloge = Date.now) {
    this.fichier = fichier;
    this.noter = noter;
    this.horloge = horloge;
    if (fichier) {
      try { this.d = { ...this.d, ...JSON.parse(fs.readFileSync(fichier, "utf8")) }; } catch { /* absent : aucun code défini */ }
    }
  }

  private enregistrer() {
    if (!this.fichier) return;
    const maintenant = this.horloge();
    this.d.sessions = this.d.sessions.filter((s) => s.expire > maintenant);
    fs.mkdirSync(path.dirname(this.fichier), { recursive: true });
    fs.writeFileSync(`${this.fichier}.tmp`, JSON.stringify(this.d, null, 2) + "\n", { mode: 0o600 });
    fs.renameSync(`${this.fichier}.tmp`, this.fichier);
  }

  etat(): EtatAcces {
    const c = this.d.code;
    return { codeDefini: !!c, longueur: c?.longueur ?? null, modifie: c?.modifie ?? null, bloqueJusqua: this.bloqueJusqua > this.horloge() ? this.bloqueJusqua : null };
  }

  jetonValide(jeton: string | undefined) {
    if (!jeton) return false;
    const e = empreinte(jeton), maintenant = this.horloge();
    return this.d.sessions.some((s) => s.empreinte === e && s.expire > maintenant);
  }

  // Vérifie un code (mêmes essais comptés et même attente que pour autoriser un appareil).
  verifier(code: string, origine?: string): { ok: true } | { erreur: string; restants?: number; attente?: number } {
    const maintenant = this.horloge(), c = this.d.code;
    if (!c) return { erreur: "aucun code défini : le créer sur l'écran du coffret (Réglages › Code d'accès)" };
    if (this.bloqueJusqua > maintenant) return { erreur: "trop d'essais", attente: Math.ceil((this.bloqueJusqua - maintenant) / 1000) };
    const attendu = Buffer.from(c.empreinte, "hex"), recu = Buffer.from(hacher(String(code), c.sel), "hex");
    if (codeValide(code) && crypto.timingSafeEqual(attendu, recu)) {
      this.faux = 0;
      return { ok: true };
    }
    this.faux++;
    if (this.faux >= ESSAIS) {
      this.faux = 0;
      this.bloqueJusqua = maintenant + ATTENTE_MS;
      this.noter("warn", `Code faux (${ESSAIS}ᵉ essai) : attente d'1 min`, origine);
      return { erreur: "trop d'essais", attente: ATTENTE_MS / 1000 };
    }
    this.noter("warn", `Code faux (${this.faux === 1 ? "1er" : `${this.faux}ᵉ`} essai)`, origine);
    return { erreur: "code incorrect", restants: ESSAIS - this.faux };
  }

  // Essai d'un code : jeton d'appareil si juste ; sinon essais restants ou attente.
  essayer(code: string, origine?: string): { jeton: string } | { erreur: string; restants?: number; attente?: number } {
    const r = this.verifier(code, origine);
    if ("erreur" in r) return r;
    const jeton = crypto.randomBytes(32).toString("hex");
    this.d.sessions.push({ empreinte: empreinte(jeton), expire: this.horloge() + DUREE_SESSION });
    this.enregistrer();
    this.noter("info", "Appareil autorisé pour 90 jours", origine);
    return { jeton };
  }

  // Nouveau code (écran du coffret seulement) : les appareils mémorisés devront le ressaisir.
  changer(code: string, origine?: string) {
    if (!codeValide(code)) return { erreur: "code de 4 à 6 chiffres attendu" };
    const sel = crypto.randomBytes(16).toString("hex");
    const premier = !this.d.code;
    this.d = { code: { sel, empreinte: hacher(code, sel), longueur: code.length, modifie: this.horloge() }, sessions: [] };
    this.faux = 0;
    this.bloqueJusqua = 0;
    this.enregistrer();
    this.noter("info", premier ? "Code d'accès créé" : "Code d'accès changé · appareils à réautoriser", origine);
    return {};
  }
}

// Lecture du cookie sans dépendance.
export function lireCookie(entete: string | undefined, nom = COOKIE) {
  for (const morceau of (entete ?? "").split(";")) {
    const [k, ...v] = morceau.trim().split("=");
    if (k === nom) return decodeURIComponent(v.join("="));
  }
  return undefined;
}
export const ecrireCookie = (jeton: string) =>
  `${COOKIE}=${jeton}; Max-Age=${DUREE_SESSION / 1000}; Path=/; HttpOnly; SameSite=Strict`;
