// État central de l'application : mesures des pièces, chaudière, mode et réglages ; recalcule la pièce virtuelle,
// tient le journal des événements (DON-03, persisté au lot 2) et notifie les abonnés.
import { EventEmitter } from "node:events";
import type { Chaudiere, Etat, Mode, Piece, PieceAffichee, Reglages } from "../commun/types.ts";
import { calculerPieceVirtuelle, estMuette, filtrerMesure } from "./piece-virtuelle.ts";
import { appliquerReglages, LIBELLES, type Persiste } from "./reglages.ts";

export type Gravite = "info" | "warn" | "alerte" | "retour";
export type Categorie = "mode" | "reglage" | "lien" | "valeur" | "acces" | "systeme";
export interface Evenement {
  heure: number;
  categorie: Categorie;
  gravite: Gravite;
  titre: string;
  detail?: string;
  origine?: string;             // « écran du coffret », adresse réseau…
}

const NOMS_MODES: Record<Mode, string> = { auto: "Auto", horsgel: "Hors gel", arret: "Arrêt", boost: "Boost" };
const fr = (v: number) => String(v).replace(".", ",");

export interface OptionsMagasin {
  liens: Etat["liens"];
  persiste: Persiste;
  enregistrer?: (p: Persiste) => void;   // appelé à chaque changement de mode ou de réglage
  horloge?: () => number;
}

export class Magasin extends EventEmitter {
  private etat: Etat;
  private mesures = new Map<string, Piece>();
  private muettes = new Set<string>();
  private alerteGardeFou = false;
  private readonly demarrage: number;
  private enAttente = false;
  private readonly horloge: () => number;
  private readonly sauver: (p: Persiste) => void;

  constructor(o: OptionsMagasin) {
    super();
    this.horloge = o.horloge ?? Date.now;
    this.sauver = o.enregistrer ?? (() => {});
    const maintenant = this.horloge();
    this.demarrage = maintenant;
    this.etat = {
      heure: maintenant,
      mode: o.persiste.mode,
      modeAvantBoost: null,
      boostJusqua: null,
      pieces: [],
      reglages: o.persiste.reglages,
      virtuelle: calculerPieceVirtuelle([], { mode: o.persiste.mode, reglages: o.persiste.reglages, maintenant }),
      chaudiere: {
        ambianceZ1: null, consigneZ1: null, modeZ1: null, modeFonctionnement: null,
        temperatureExterieure: null, temperatureECS: null, temperatureCDC: null, maj: null,
      },
      liens: o.liens,
    };
  }

  instantane(): Etat {
    return this.etat;
  }

  // ---- journal (DON-03)
  noter(e: Omit<Evenement, "heure">) {
    const ev: Evenement = { heure: this.horloge(), ...e };
    this.emit("journal", ev);
  }

  // ---- mesures
  majPiece(nouvelle: Piece) {
    const { piece, rejet } = filtrerMesure(this.mesures.get(nouvelle.id), nouvelle);
    if (rejet) this.noter({ categorie: "valeur", gravite: "warn", titre: `Valeur ignorée · ${nouvelle.nom}`, detail: `${rejet} (GF-03)` });
    this.mesures.set(piece.id, piece);
    this.recalculer();
  }

  majChaudiere(partiel: Partial<Chaudiere>) {
    Object.assign(this.etat.chaudiere, partiel, { maj: this.horloge() });
    this.signaler();
  }

  majLiens(partiel: Partial<Etat["liens"]>) {
    Object.assign(this.etat.liens, partiel);
    this.signaler();
  }

  // ---- modes (MOD-01 à 07)
  choisirMode(mode: Mode, origine?: string) {
    const e = this.etat;
    if (mode === "boost") {
      if (e.mode !== "boost") e.modeAvantBoost = e.mode;
      e.boostJusqua = this.horloge() + e.reglages.boostMin * 60_000;
      e.mode = "boost";
      this.noter({ categorie: "mode", gravite: "info", titre: `Boost lancé · ${e.reglages.boostMin} min`, origine });
    } else {
      if (mode === e.mode) return;
      e.mode = mode;
      e.modeAvantBoost = null;
      e.boostJusqua = null;
      this.noter({ categorie: "mode", gravite: "info", titre: `Mode ${NOMS_MODES[mode]}${mode === "horsgel" ? ` · ${fr(e.reglages.horsGel)} °C` : ""}`, origine });
    }
    this.persister();
    this.recalculer();
  }

  arreterBoost(origine?: string, fin = false) {
    const e = this.etat;
    if (e.mode !== "boost") return;
    e.mode = e.modeAvantBoost ?? "auto";
    e.modeAvantBoost = null;
    e.boostJusqua = null;
    this.noter({ categorie: "mode", gravite: "info", titre: fin ? "Boost terminé" : "Boost arrêté", detail: `retour au mode ${NOMS_MODES[e.mode]}`, origine });
    this.persister();
    this.recalculer();
  }

  // ---- réglages (CFG-01, CFG-05)
  modifierReglages(partiel: Record<string, unknown>, origine?: string): { erreur?: string } {
    const res = appliquerReglages(this.etat.reglages, partiel);
    if ("erreur" in res) return { erreur: res.erreur };
    const avant = this.etat.reglages;
    this.etat.reglages = res.reglages;
    for (const cle of Object.keys(partiel) as (keyof Reglages)[]) {
      if (cle === "exclues") continue;
      if (avant[cle] !== res.reglages[cle])
        this.noter({ categorie: "reglage", gravite: "info", titre: `${LIBELLES[cle][0]} : ${fr(avant[cle] as number)} → ${fr(res.reglages[cle] as number)} ${LIBELLES[cle][1]}`, origine });
    }
    const nom = (id: string) => this.mesures.get(id)?.nom ?? id;
    for (const id of res.reglages.exclues) if (!avant.exclues.includes(id))
      this.noter({ categorie: "reglage", gravite: "info", titre: `${nom(id)} exclue du calcul`, origine });
    for (const id of avant.exclues) if (!res.reglages.exclues.includes(id))
      this.noter({ categorie: "reglage", gravite: "info", titre: `${nom(id)} prise en compte`, origine });
    this.persister();
    this.recalculer();
    return {};
  }

  exclure(id: string, exclue: boolean, origine?: string) {
    const ex = this.etat.reglages.exclues.filter((x) => x !== id);
    return this.modifierReglages({ exclues: exclue ? [...ex, id] : ex }, origine);
  }

  // ---- calcul
  recalculer() {
    const e = this.etat, maintenant = this.horloge();
    if (e.mode === "boost" && e.boostJusqua !== null && maintenant >= e.boostJusqua) return this.arreterBoost(undefined, true);

    // pièces muettes : signalées à l'entrée et à la sortie (GF-02)
    const pieces: PieceAffichee[] = [...this.mesures.values()].map((p) => ({
      ...p, exclue: e.reglages.exclues.includes(p.id), muette: estMuette(p, e.reglages, maintenant),
    }));
    for (const p of pieces) {
      if (p.muette && !this.muettes.has(p.id)) {
        this.muettes.add(p.id);
        if (p.maj !== null) this.noter({ categorie: "lien", gravite: "warn", titre: `${p.nom} muette`, detail: `pas de mesure depuis ${e.reglages.muetteMin} min, ignorée` });
      } else if (!p.muette && this.muettes.delete(p.id)) {
        this.noter({ categorie: "lien", gravite: "retour", titre: `${p.nom} de nouveau à jour` });
      }
    }
    e.pieces = pieces;

    const avant = e.virtuelle;
    e.virtuelle = calculerPieceVirtuelle([...this.mesures.values()], { mode: e.mode, reglages: e.reglages, maintenant });
    const v = e.virtuelle;
    // GF-01 : alerte quand plus aucune pièce n'est retenue (au démarrage : après le délai « pièce muette » sans mesure)
    const sansPiece = v.piecesRetenues === 0 && e.mode !== "arret"
      && (this.mesures.size > 0 || maintenant - this.demarrage > e.reglages.muetteMin * 60_000);
    if (sansPiece && !this.alerteGardeFou) {
      this.alerteGardeFou = true;
      this.noter({ categorie: "lien", gravite: "alerte", titre: "Garde-fou : aucune pièce à jour", detail: `consigne ${fr(v.consigne)} °C, ambiance = consigne` });
    } else if (!sansPiece && this.alerteGardeFou && v.piecesRetenues > 0) {
      this.alerteGardeFou = false;
      this.noter({ categorie: "lien", gravite: "retour", titre: "Garde-fou levé", detail: `${v.piecesRetenues} pièce${v.piecesRetenues > 1 ? "s" : ""} à jour` });
    }
    if (avant.ambiance !== v.ambiance || avant.consigne !== v.consigne) this.emit("virtuelle", v);
    this.signaler();
  }

  private persister() {
    this.sauver({ reglages: this.etat.reglages, mode: this.etat.mode });
  }

  // Regroupe les changements d'un même tour de boucle en une seule notification.
  private signaler() {
    if (this.enAttente) return;
    this.enAttente = true;
    queueMicrotask(() => {
      this.enAttente = false;
      this.etat.heure = this.horloge();
      this.emit("change", this.etat);
    });
  }
}
