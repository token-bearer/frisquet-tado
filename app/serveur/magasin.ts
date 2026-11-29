// État central de l'application : pièces, chaudière, mode ; recalcule la pièce virtuelle et notifie les abonnés.
import { EventEmitter } from "node:events";
import type { Chaudiere, Etat, Mode, Piece } from "../commun/types.ts";
import { calculerPieceVirtuelle } from "./piece-virtuelle.ts";
import { config } from "./config.ts";

export class Magasin extends EventEmitter {
  private etat: Etat;
  private enAttente = false;

  constructor(liens: Etat["liens"]) {
    super();
    this.etat = {
      heure: Date.now(),
      mode: "auto",
      boostJusqua: null,
      pieces: [],
      virtuelle: calculerPieceVirtuelle([], this.options()),
      chaudiere: {
        ambianceZ1: null, consigneZ1: null, modeZ1: null, modeFonctionnement: null,
        temperatureExterieure: null, temperatureECS: null, temperatureCDC: null, maj: null,
      },
      liens,
    };
  }

  private options() {
    return { consigne: config.consigneFixe, maintenant: Date.now(), gardeFouMs: config.gardeFouMs };
  }

  instantane(): Etat {
    return this.etat;
  }

  majPiece(piece: Piece) {
    const i = this.etat.pieces.findIndex((p) => p.id === piece.id);
    if (i < 0) this.etat.pieces.push(piece);
    else this.etat.pieces[i] = piece;
    this.recalculer();
  }

  majChaudiere(partiel: Partial<Chaudiere>) {
    Object.assign(this.etat.chaudiere, partiel, { maj: Date.now() });
    this.signaler();
  }

  majLiens(partiel: Partial<Etat["liens"]>) {
    Object.assign(this.etat.liens, partiel);
    this.signaler();
  }

  // Mode et boost : mémorisés et affichés ; leur effet sur la consigne envoyée reste à définir.
  choisirMode(mode: Mode) {
    this.etat.mode = mode;
    this.signaler();
  }

  boost(actif: boolean, minutes = 30) {
    this.etat.boostJusqua = actif ? Date.now() + minutes * 60_000 : null;
    this.signaler();
  }

  recalculer() {
    if (this.etat.boostJusqua !== null && Date.now() > this.etat.boostJusqua) this.etat.boostJusqua = null;
    const avant = this.etat.virtuelle;
    this.etat.virtuelle = calculerPieceVirtuelle(this.etat.pieces, this.options());
    if (avant.ambiance !== this.etat.virtuelle.ambiance || avant.consigne !== this.etat.virtuelle.consigne)
      this.emit("virtuelle", this.etat.virtuelle);
    this.signaler();
  }

  // Regroupe les changements d'un même tour de boucle en une seule notification.
  private signaler() {
    if (this.enAttente) return;
    this.enAttente = true;
    queueMicrotask(() => {
      this.enAttente = false;
      this.etat.heure = Date.now();
      this.emit("change", this.etat);
    });
  }
}
