#!/bin/bash
# Publie l'app : un seul envoi (commit) regroupant tous les fichiers modifiés, puis push vers GitHub.
# GitHub Pages met ensuite le site à jour en ~1 minute.
# Usage : bash tools/publish.sh "message"
set -e
cd "$(dirname "$0")/.."
MSG="${1:-Mise à jour}"
git add -A
if git diff --cached --quiet; then echo "Rien à publier."; exit 0; fi
git diff --cached --stat
git commit -q -F - <<EOF
$MSG

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git push -q origin main
echo "Publié : $(git log -1 --format='%h %s')"
