#!/usr/bin/env bash
# Depuis le Mac : copie le code du dépôt (suivi ou nouveau, hors fichiers ignorés) vers le Pi (~/frisquet), puis relance le service s'il est installé.
# Le dépôt n'est pas cloné sur le Pi (privé, pas d'identifiants dessus) : ni .git, ni .env, ni données, ni secrets.
# Usage : deploiement/pi/deployer.sh [--matter]   (--matter : recopie aussi le fabric outils/matter/.matter-data)
# Hôte : PI=pi@frisquet.local par défaut ; SSH_OPTS pour forcer l'IPv6 (-6) si l'IPv4 ne passe pas.
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"

PI=${PI:-pi@frisquet.local}
SSH="ssh -i $HOME/.ssh/id_ed25519_frisquet -o IdentitiesOnly=yes ${SSH_OPTS:-}"

git ls-files --cached --others --exclude-standard | rsync -a --files-from=- -e "$SSH" ./ "$PI:frisquet/"
git log -1 --format='%h %ct' | $SSH "$PI" 'cat > frisquet/app/.commit'
if [ "${1:-}" = "--matter" ]; then
  echo "Fabric Matter recopié : arrêter tout contrôleur sur le Mac (un seul actif à la fois)."
  rsync -a -e "$SSH" outils/matter/.matter-data "$PI:frisquet/outils/matter/"
fi
# Dépendances et interface, puis relance sans sudo : l'application (lancée en pi) s'arrête proprement sur SIGTERM
# et systemd la relance (Restart=always, 5 s).
$SSH "$PI" 'cd frisquet/app && npm ci --no-audit --no-fund --loglevel=error && npm run build --silent \
  && { pkill -TERM -u "$USER" -f "[n]ode .*serveur/index.ts" && echo "Service relancé." || echo "Service non démarré."; }'
