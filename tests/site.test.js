"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { execFileSync } = require("node:child_process");
const root = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
const sources = fs.readdirSync(path.join(root, "js")).map(f => "js/" + f);

test("every icon in use exists", async () => {
  const { iconNames } = await import("../scripts/icon-names.mjs");
  const have = new Function(read("js/icons.js") + "; return FW_ICONS;")();
  assert.deepEqual(iconNames(root).filter(n => !have[n]), []);
});
test("index.html loads every script, and every local file it names exists", () => {
  const html = read("index.html"), named = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m => m[1]);
  for (const f of named) assert.ok(fs.existsSync(path.join(root, f)), f);
  for (const f of sources) assert.ok(named.includes(f), f + " is not loaded");
});
test("every action named in the markup has a handler", () => {
  const all = sources.map(read).join("\n"), used = new Set([...(all + read("index.html")).matchAll(/data-(?:act|change|submit|input)="([a-z0-9-]+)"/g)].map(m => m[1]));
  for (const m of all.matchAll(/menuItem\("([a-z0-9-]+)"/g)) used.add(m[1]);
  const missing = [...used].filter(n => !new RegExp('(?:^|[\\s{,])(?:"' + n + '"|' + n.replace(/-/g, "\\-") + ")(?::|,| \\})", "m").test(all.replace(/data-\w+="[^"]*"/g, "")));
  assert.deepEqual(missing, []);
});
test("the published site stores its files for offline use", () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fw-")), "site");
  execFileSync(process.execPath, [path.join(root, "scripts/stamp.mjs"), out]);
  const sw = fs.readFileSync(path.join(out, "sw.js"), "utf8"), files = JSON.parse(sw.match(/const FILES = (\[.*\]);/)[1]);
  assert.match(sw, /const VERSION = "\d{4}\.\d\d\.\d\d-[0-9a-f]{7}"/);
  for (const f of ["css/app.css", "js/app.js", "vendor/leaflet.js", "vendor/firebase-auth-compat.js"]) assert.ok(files.includes(f), f);
  for (const f of files) assert.ok(fs.existsSync(path.join(out, f)), f);
  fs.rmSync(path.dirname(out), { recursive: true });
});
test("the new map asks for its saved streets under the names the offline pack uses", () => {
  const src = read("js/vmap.js"), base = src.match(/const VT = "([^"]+)"/)[1], style = src.match(/tiles: \["(fw:[^"]+)"\]/)[1], cut = Number(src.match(/VT \+ req\.url\.slice\((\d+)\)/)[1]);
  const key = new Function("VT", src.match(/const vtKey = .*;/)[0] + " return vtKey;")(base);
  assert.equal(base + style.replace("{z}", 14).replace("{x}", 3).replace("{y}", 5).slice(cut), key(14, 3, 5));
});
