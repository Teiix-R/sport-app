#!/bin/sh
# Au démarrage du conteneur : récupère la bibliothèque d'exercices et les images si elles manquent.
set -u
cd /app/public
RAW=https://raw.githubusercontent.com/yuhonas/free-exercise-db/main
mkdir -p data img/ex
[ -s data/exercises.json ] || wget -q -O data/exercises.json "$RAW/dist/exercises.json" || echo "bibliothèque non téléchargée"
for id in $(grep -o "img: '[^']*'" /app/public/program.js | sed "s/img: '//;s/'//" | sort -u); do
  mkdir -p "img/ex/$id"
  for k in 0 1; do [ -s "img/ex/$id/$k.jpg" ] || wget -q -O "img/ex/$id/$k.jpg" "$RAW/exercises/$id/$k.jpg" || rm -f "img/ex/$id/$k.jpg"; done
done
