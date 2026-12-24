#!/bin/sh
# Renders the given photographs, or all of them, in steps of under a minute, one at a time.
cd "$(dirname "$0")/../.."
for n in ${@:-still spiral colonnade slab road dunes china fold plates cloth moon bore}; do
  while :; do nice -n 5 node tools/scenes/render.mjs $n --seconds 40; c=$?; [ $c = 3 ] || break; done
done
