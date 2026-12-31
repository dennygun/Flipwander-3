/* Colour combinations from Sanzo Wada's "A Dictionary of Color Combinations" (Haishoku Soukan, 1933-34).
   Colour values: github.com/mattdesl/dictionary-of-colour-combinations, from data by Dain M. Blodorn Kim (github.com/dblodorn/sanzo-wada, MIT, Copyright (c) 2024 Dain Blodorn).

The MIT License (MIT)
Copyright (c) 2020 Matt DesLauriers

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE
OR OTHER DEALINGS IN THE SOFTWARE.
*/
/* Each journey can wear one. "colors" are the book's own, shown as they are. The app itself takes only their hue
   (key, paper, glow) and strength (deep, soft); lightness stays fixed in the stylesheet, so text reads equally well in all of them. */
const PALETTES = [
  { no: 338, name: "Dusky green", colors: ["#a62c37", "#fcb315", "#004f46", "#c0a9b3"], key: 182, deep: 0.061, soft: 0.052, paper: 78, glow: 350 },
  { no: 294, name: "Cossack green", colors: ["#f5ecc2", "#fdbf68", "#437742", "#97acc8"], key: 144, deep: 0.099, soft: 0.074, paper: 97, glow: 74 },
  { no: 243, name: "Olive green", colors: ["#bb7125", "#ebd3a2", "#6b7140", "#34454c"], key: 115, deep: 0.07, soft: 0.053, paper: 85, glow: 61 },
  { no: 302, name: "Antwerp blue", colors: ["#fdbf68", "#c2ae93", "#bce4e5", "#007190"], key: 225, deep: 0.064, soft: 0.073, paper: 198, glow: 74 },
  { no: 151, name: "Vanderpoel blue", colors: ["#f5ecc2", "#f99d1b", "#064f6e"], key: 234, deep: 0.071, soft: 0.062, paper: 97, glow: 67 },
  { no: 126, name: "Lyons blue", colors: ["#ebd3a2", "#e2b540", "#1c4286"], key: 261, deep: 0.122, soft: 0.091, paper: 85, glow: 87 },
  { no: 156, name: "Violet", colors: ["#d6b43e", "#96d1aa", "#4f4086"], key: 291, deep: 0.113, soft: 0.084, paper: 155, glow: 93 },
  { no: 174, name: "Taupe", colors: ["#f8b6ba", "#c0a9b3", "#7a4456"], key: 359, deep: 0.078, soft: 0.058, paper: 15, glow: 350 },
  { no: 273, name: "Pansy purple", colors: ["#f9c1ce", "#7d133a", "#a36752", "#b6bfc1"], key: 6, deep: 0.13, soft: 0.1, paper: 3, glow: 213 },
  { no: 263, name: "Burnt sienna", colors: ["#ae5224", "#eeb480", "#b5decc", "#34454c"], key: 45, deep: 0.098, soft: 0.1, paper: 167, glow: 63 },
  { no: 296, name: "Raw umber", colors: ["#f5ecc2", "#d8a37b", "#71502f", "#34454c"], key: 65, deep: 0.065, soft: 0.049, paper: 97, glow: 58 }
];
const paletteOf = trip => trip && PALETTES.find(p => p.no === trip.palette) || null;
/** Colours for a new journey: the combination used least so far. The order keeps neighbours far apart, so two trips in a row never look alike. */
function nextPalette() {
  const used = no => state.trips.filter(t => t.palette === no).length;
  return [302, 263, 156, 294, 273, 151, 296, 338, 174, 126, 243].reduce((best, no) => used(no) < used(best) ? no : best);
}
/** Dresses the whole page in a journey's colours, or in FlipWander's own green. */
function wearPalette(p) {
  const root = document.documentElement;
  if (!p) return void delete root.dataset.wada;
  root.dataset.wada = p.no;
  for (const k of ["key", "deep", "soft", "paper", "glow"]) root.style.setProperty("--w-" + k, p[k]);
}
/** The combination itself, side by side as in the book. */
const swatch = p => h`<span class="swatch" aria-hidden="true">${(p ? p.colors : ["#294b3b", "#a9ceb7", "#e9f0e7"]).map(c => h`<i style="background:${c}"></i>`)}</span>`;
function openPalettes() {
  const t = activeTrip(), now = paletteOf(t);
  const tile = p => h`<button type="button" class="wada" data-act="set-palette" data-no="${p ? p.no : 0}" aria-pressed="${p === now}">${swatch(p)}<b>${p ? p.name : "FlipWander"}</b><small>${p ? "No. " + p.no : "Original"}</small></button>`;
  openDialog({ title: "Colours", eyebrow: t.title, size: "sm", body: h`<div class="wadas">${tile(null)}${PALETTES.map(tile)}</div>
    <p class="small muted">Combinations collected by the Japanese artist Sanzo Wada in the 1930s, with their numbers in his book. People you share this journey with see its colours too.</p>` });
}
