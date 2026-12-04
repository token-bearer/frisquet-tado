// Rétroéclairage de l'écran du coffret (IHM-06) : la veille de l'interface l'éteint, le tap de réveil le rallume.
// Linux : /sys/class/backlight/<écran>/bl_power (0 = allumé, 4 = éteint), écrit par l'utilisateur de l'app grâce à
// la règle udev posée par deploiement/pi/installer.sh. Ailleurs (Mac de développement) : sans effet.
import fs from "node:fs";
import path from "node:path";

const RACINE = "/sys/class/backlight";

export function creerEcran() {
  let dossier: string | null = null;
  try { dossier = fs.readdirSync(RACINE).map((n) => path.join(RACINE, n))[0] ?? null; } catch { /* pas de rétroéclairage */ }
  let allume = true;

  return {
    disponible: dossier !== null,
    get allume() { return allume; },
    /** Allume ou éteint ; renvoie une erreur lisible si l'écriture est refusée (règle udev absente). */
    regler(on: boolean): string | null {
      allume = on;
      if (!dossier) return null;
      try {
        fs.writeFileSync(path.join(dossier, "bl_power"), on ? "0" : "4");
        return null;
      } catch (e) {
        return `rétroéclairage non piloté (${(e as NodeJS.ErrnoException).code ?? e}) : règle udev manquante ?`;
      }
    },
  };
}
