// Builds the published site: copies the app to a folder and gives the service worker its file list and version.
// Usage: node scripts/stamp.mjs [folder, default _site]
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url)), out = process.argv[2] || join(root, "_site");
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const item of ["index.html", "manifest.webmanifest", "sw.js", "css", "js", "icons", "vendor"]) cpSync(join(root, item), join(out, item), { recursive: true });

const walk = dir => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(out).map(p => relative(out, p).split(sep).join("/")).sort(), hash = createHash("sha256");
for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
const date = new Date().toISOString().slice(0, 10).replaceAll("-", "."), version = date + "-" + hash.digest("hex").slice(0, 7);
// The PDF reader and the new map are large and not used by everyone, so they are stored the first time they are needed.
const precache = files.filter(f => !/^(index\.html|sw\.js)$|\.md$|^vendor\/(pdf|maplibre-gl)/.test(f));

const edit = (file, pairs) => {
  let text = readFileSync(join(out, file), "utf8");
  for (const [from, to] of pairs) { if (!text.includes(from)) throw new Error(file + " no longer contains " + from); text = text.replace(from, () => to); }
  writeFileSync(join(out, file), text);
};
edit("sw.js", [['const VERSION = "dev";', `const VERSION = ${JSON.stringify(version)};`], ["const FILES = [];", `const FILES = ${JSON.stringify(precache)};`]]);
edit("js/version.js", [['"dev"', JSON.stringify(version)]]);
console.log(`${version}: ${files.length} files, ${precache.length} stored for offline use`);
