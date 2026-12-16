#!/bin/sh
# Facultatif : copie sur ton serveur les images des 887 exercices de la bibliothèque (environ 50 Mo),
# pour ne plus dépendre de GitHub. Sans ça, elles s'affichent depuis GitHub.
set -eu
cd "$(dirname "$0")/../public"
for id in $(node -e "for (const x of require('./data/exercises.json')) console.log(x.id)"); do
  mkdir -p "img/ex/$id"
  for k in 0 1; do
    [ -f "img/ex/$id/$k.jpg" ] || curl -sfL -o "img/ex/$id/$k.jpg" "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/$id/$k.jpg" || true
  done
done
echo "Images téléchargées. Reconstruis l'appli : docker compose up -d --build"
