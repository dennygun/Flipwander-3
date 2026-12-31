/* The new map: MapLibre with OpenFreeMap streets, drawn on the device in FlipWander's own colours. views.js falls back to the old map when it cannot run. */
"use strict";

const VT = "https://tiles.openfreemap.org/planet", VT_CACHE = "fw-vector-tiles", VT_MAX = 600;
let vtSource = null, vtGot = 0, vtFailed = 0;
/** Tiles are stored under an address without the weekly data version, so a saved map keeps working after the streets are updated. */
const vtKey = (z, x, y) => `${VT}/${z}/${x}/${y}.pbf`;
const vtTemplate = () => vtSource || (vtSource = getJson(VT).then(j => { if (!j.tiles || !/^https:/.test(j.tiles[0])) throw new Error("No tiles"); return j.tiles[0]; }).catch(e => { vtSource = null; throw e; }));
async function vtDownload(key, signal) {
  const [, z, x, y] = key.match(/(\d+)\/(\d+)\/(\d+)\.pbf$/), template = await vtTemplate(), ctl = new AbortController(), stop = () => ctl.abort(), t = setTimeout(stop, 15000);
  if (signal) signal.addEventListener("abort", stop);
  try {
    const r = await fetch(template.replace("{z}", z).replace("{x}", x).replace("{y}", y), { credentials: "omit", signal: ctl.signal });
    // No tile means nothing to draw there, such as open sea.
    if (!r.ok && r.status !== 404) throw new Error("HTTP " + r.status);
    return new Response(r.ok ? await r.arrayBuffer() : new ArrayBuffer(0));
  } finally { clearTimeout(t); if (signal) signal.removeEventListener("abort", stop); }
}
async function vtTile(key, signal) {
  const saved = "caches" in window && await caches.match(key).catch(() => null);
  if (saved) return saved.arrayBuffer();
  const res = await vtDownload(key, signal), data = await res.clone().arrayBuffer();
  if ("caches" in window) caches.open(VT_CACHE).then(async c => {
    await c.put(key, res);
    if (Math.random() < .05) { const keys = await c.keys(); await Promise.all(keys.slice(0, Math.max(0, keys.length - VT_MAX)).map(k => c.delete(k))); }
  }).catch(() => {});
  return data;
}

let mlLoading = null;
const loadMapLibre = () => mlLoading || (mlLoading = (async () => {
  const css = document.createElement("link"), styled = new Promise((ok, no) => { css.onload = ok; css.onerror = no; });
  css.rel = "stylesheet"; css.href = "vendor/maplibre-gl.css"; document.head.prepend(css);
  const [ml] = await Promise.all([import(new URL("vendor/maplibre-gl.mjs", document.baseURI).href), styled]);
  ml.addProtocol("fw", async (req, ctl) => {
    try { const data = await vtTile(VT + req.url.slice(5), ctl.signal); vtGot++; return { data }; }
    catch (e) { if (!ctl.signal.aborted) vtFailed++; throw e; }
  });
  return ml;
})().catch(e => { mlLoading = null; throw e; }));

/** The look of the map. The fonts are the device's own, so there is no font to download and labels work without a signal. */
function mapStyle(dark, routes) {
  const c = dark
    ? { land: "#151d18", town: "#19231d", green: "#1c2f24", water: "#14303b", build: "#212c25", buildTop: "#2b3830", road: "#2b3830", main: "#3a4a40", fast: "#4f5f47", edge: "#121a15", rail: "#526159", line: "#5c6c62", text: "#c6d2c8", soft: "#8b9b90", sea: "#7fb0c0", halo: "#121a15", station: "#f09a86" }
    : { land: "#f1f4ec", town: "#ebefe5", green: "#d2e4cd", water: "#a9d0da", build: "#e0e5d9", buildTop: "#d5dccd", road: "#ffffff", main: "#ffffff", fast: "#f7dfa6", edge: "#cdd6c8", rail: "#a5b0a7", line: "#94a198", text: "#26332b", soft: "#5a675f", sea: "#31687a", halo: "#f8fbf5", station: "#b3341f" };
  const font = ["system-ui", "Noto Sans"], bold = ["FW Semibold", "system-ui", "Noto Sans"], zoom = (...stops) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops];
  const cls = (...v) => ["match", ["get", "class"], v, true, false], sub = (...v) => ["match", ["get", "subclass"], v, true, false], src = l => ({ source: "streets", "source-layer": l });
  const latin = ["coalesce", ["get", "name:latin"], ["get", "name_en"], ["get", "name"]], names = gap => ["case", ["has", "name:nonlatin"], ["concat", ["coalesce", ["get", "name:latin"], ""], gap, ["get", "name:nonlatin"]], latin];
  const label = (id, layer, filter, size, extra = {}, paint = {}) => ({ id, type: "symbol", ...src(layer), ...(filter ? { filter } : {}), ...(extra.minzoom ? { minzoom: extra.minzoom } : {}), ...(extra.maxzoom ? { maxzoom: extra.maxzoom } : {}), layout: { "text-field": names("\n"), "text-font": font, "text-size": size, "text-max-width": 8, "text-padding": 6, ...extra.layout }, paint: { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 1.6, ...paint } });
  const road = (id, filter, color, width, minzoom, extra = {}) => ({ id, type: "line", ...src("transportation"), filter: ["all", ["!=", ["geometry-type"], "Polygon"], filter], minzoom, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": width, "line-opacity": ["match", ["get", "brunnel"], "tunnel", .5, 1], ...extra } });
  const small = cls("minor", "service", "track"), mid = cls("primary", "secondary", "tertiary", "trunk"), big = cls("motorway");
  return {
    version: 8, sources: { streets: { type: "vector", tiles: ["fw:///{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>, data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }, routes: { type: "geojson", data: routes } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": c.land } },
      { id: "town", type: "fill", ...src("landuse"), filter: cls("residential", "suburb", "neighbourhood", "commercial", "retail"), paint: { "fill-color": c.town } },
      { id: "woods", type: "fill", ...src("landcover"), filter: cls("wood", "grass"), paint: { "fill-color": c.green, "fill-opacity": .7 } },
      { id: "parks", type: "fill", ...src("park"), paint: { "fill-color": c.green, "fill-opacity": zoom(6, .35, 12, .9) } },
      { id: "graves", type: "fill", ...src("landuse"), filter: cls("cemetery", "stadium", "zoo", "theme_park"), paint: { "fill-color": c.green } },
      { id: "water", type: "fill", ...src("water"), filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": c.water } },
      { id: "rivers", type: "line", ...src("waterway"), filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "line-color": c.water, "line-width": zoom(8, .6, 14, 2, 18, 7) } },
      { id: "airfields", type: "line", ...src("aeroway"), minzoom: 11, filter: cls("runway", "taxiway"), paint: { "line-color": c.edge, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 11, ["match", ["get", "class"], "runway", 3, .5], 17, ["match", ["get", "class"], "runway", 50, 14]] } },
      { id: "buildings", type: "fill", ...src("building"), minzoom: 13.5, paint: { "fill-color": c.build, "fill-outline-color": c.buildTop, "fill-opacity": zoom(13.5, 0, 14.5, 1) } },
      road("paths", cls("path"), c.line, zoom(15, .6, 19, 2), 15, { "line-dasharray": [2, 2] }),
      road("small-edge", small, c.edge, zoom(13, 1, 16, 6.5, 19, 24), 13), road("mid-edge", mid, c.edge, zoom(9, 1.4, 14, 6, 18, 30), 9), road("big-edge", big, c.edge, zoom(6, 1.4, 14, 8, 18, 34), 6),
      road("small", small, c.road, zoom(12, .5, 16, 5, 19, 21), 12), road("mid", mid, c.main, zoom(8, .5, 14, 4.4, 18, 26), 8), road("big", big, c.fast, zoom(5, .5, 14, 6, 18, 30), 5),
      road("rail", cls("rail", "transit"), c.rail, zoom(9, .5, 14, 1.4, 18, 3), 9), road("rail-ties", cls("rail", "transit"), c.rail, zoom(13, 3, 18, 8), 13, { "line-dasharray": [.2, 4] }), road("ferries", cls("ferry"), c.sea, 1, 7, { "line-dasharray": [4, 3], "line-opacity": .7 }),
      { id: "borders", type: "line", ...src("boundary"), filter: ["all", ["<=", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], paint: { "line-color": c.line, "line-width": ["match", ["get", "admin_level"], 2, 1.2, .6], "line-dasharray": [3, 2] } },
      { id: "towers", type: "fill-extrusion", ...src("building"), minzoom: 14.5, filter: ["!=", ["get", "hide_3d"], true], layout: { visibility: "none" }, paint: { "fill-extrusion-color": c.buildTop, "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": .8 } },
      { id: "route-edge", type: "line", source: "routes", filter: ["!", ["get", "between"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": dark ? "#0f1612" : "#ffffff", "line-width": 8, "line-opacity": .85 } },
      { id: "route", type: "line", source: "routes", filter: ["!", ["get", "between"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 4 } },
      { id: "between", type: "line", source: "routes", filter: ["get", "between"], paint: { "line-color": c.soft, "line-width": 2, "line-dasharray": [2, 3] } },
      label("sea-names", "water_name", null, zoom(2, 11, 14, 14), {}, { "text-color": c.sea, "text-halo-color": c.water, "text-halo-width": 1 }),
      label("small-street-names", "transportation_name", small, 12, { minzoom: 15, layout: { "symbol-placement": "line", "text-field": names(" ") } }, { "text-color": c.soft }),
      label("street-names", "transportation_name", mid, 12.5, { minzoom: 12.5, layout: { "symbol-placement": "line", "text-field": names(" ") } }, { "text-color": c.soft }),
      label("sights", "poi", ["all", cls("attraction", "museum", "park", "castle", "zoo", "art_gallery", "place_of_worship", "lodging", "shop", "restaurant", "cafe", "hospital", "town_hall", "stadium", "library", "theatre"), ["<=", ["get", "rank"], 30]], 12, { minzoom: 15 }, { "text-color": c.soft }),
      { id: "station-dots", type: "circle", ...src("poi"), minzoom: 12, filter: ["all", cls("railway"), sub("station", "subway", "halt", "tram_stop")], paint: { "circle-radius": zoom(12, 2.5, 16, 5), "circle-color": c.halo, "circle-stroke-color": c.station, "circle-stroke-width": 2 } },
      label("stations", "poi", ["all", cls("railway"), sub("station", "subway", "halt")], zoom(12, 11.5, 16, 14), { minzoom: 13, layout: { "text-font": bold, "text-anchor": "top", "text-offset": [0, .6] } }),
      label("airports", "aerodrome_label", ["has", "iata"], 13, { minzoom: 9, layout: { "text-font": bold } }),
      label("quarters", "place", cls("suburb", "quarter", "neighbourhood"), zoom(11, 11, 15, 14), { minzoom: 11, maxzoom: 16 }, { "text-color": c.soft }),
      label("villages", "place", cls("village", "hamlet", "island"), zoom(9, 11, 14, 15), { minzoom: 9 }),
      label("towns", "place", cls("town"), zoom(6, 11.5, 13, 17), { minzoom: 6 }),
      label("cities", "place", cls("city"), zoom(3, 12, 11, 21), { minzoom: 3, maxzoom: 14, layout: { "text-font": bold, "symbol-sort-key": ["coalesce", ["get", "rank"], 99] } }),
      label("countries", "place", cls("country"), zoom(1, 11, 6, 18), { maxzoom: 7, layout: { "text-font": bold, "text-field": latin } })
    ]
  };
}

// One map is kept and moved between pages, so changing the day glides there instead of starting again.
let gl = null;
function dropGl() { if (!gl) return; clearTimeout(gl.timer); gl.map.remove(); gl = null; }
/** Resolves to the controls views.js needs, or throws when the new map cannot run here. */
async function mountGl(el, stops, routes, onFail) {
  const ml = await loadMapLibre();
  if (!el.isConnected) return null;
  const dark = document.documentElement.dataset.theme === "dark", fresh = !gl;
  if (fresh) {
    const box = document.createElement("div"); box.className = "gl-box"; el.append(box);
    gl = { box, dark, pins: [], view: "" };
    try { gl.map = new ml.Map({ container: box, style: mapStyle(dark, routes), center: [115, 15], zoom: 2, maxZoom: 19, maxPitch: 60, attributionControl: false }); }
    catch (e) { gl = null; box.remove(); throw e; }
    gl.map.addControl(new ml.AttributionControl({ compact: true })); gl.map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-left");
    gl.map.on("error", () => {});
    gl.map.on("pitchend", () => { if (gl && gl.map.getLayer("towers")) gl.map.setLayoutProperty("towers", "visibility", gl.map.getPitch() > 15 ? "visible" : "none"); });
  } else {
    clearTimeout(gl.timer); el.append(gl.box); gl.map.resize();
    if (gl.dark !== dark) { gl.dark = dark; gl.map.setStyle(mapStyle(dark, routes)); }
    else { const src = gl.map.getSource("routes"); if (src) src.setData(routes); else gl.map.once("style.load", () => gl && gl.map.getSource("routes").setData(routes)); }
  }
  const me = gl, map = me.map, at = s => [s.lng, s.lat], got = vtGot, failed = vtFailed;
  if (me.popup) me.popup.remove();
  for (const p of me.pins) p.marker.remove();
  me.open = null;
  // Places that would cover each other share one pin until you zoom in. The place you opened always keeps its own.
  const group = () => {
    if (gl !== me) return;
    for (const m of me.groups || []) m.remove();
    me.groups = [];
    const near = map.getZoom() < 17 ? 26 : 0, sets = [];
    for (const pin of me.pins) {
      const p = map.project(at(pin.stop)), set = pin !== me.open && sets.find(s => s.open !== true && Math.hypot(s.p.x - p.x, s.p.y - p.y) < near);
      if (set) set.pins.push(pin); else sets.push({ p, pins: [pin], open: pin === me.open });
    }
    for (const { pins } of sets) {
      for (const pin of pins) pin.marker.getElement().hidden = pins.length > 1;
      if (pins.length < 2) continue;
      const b = document.createElement("button"), one = pins.every(x => x.color === pins[0].color), text = pins.length === 2 ? pins.map(x => x.label).join(", ") : pins.length + " places";
      b.type = "button"; b.className = "pin gl-pin gl-group"; b.title = pins.map(x => x.stop.name).join(", "); b.setAttribute("aria-label", "Zoom in on " + b.title);
      b.innerHTML = h`<i style="background:${one ? pins[0].color : "#3f4a44"}">${text}</i>`.s;
      b.addEventListener("click", e => {
        e.stopPropagation();
        const box = new ml.LngLatBounds(); pins.forEach(x => box.extend(at(x.stop)));
        map.fitBounds(box, { padding: { left: 72, top: 128, right: 40, bottom: 64 }, maxZoom: 17, duration: 800 });
      });
      me.groups.push(new ml.Marker({ element: b }).setLngLat([pins.reduce((n, x) => n + x.stop.lng, 0) / pins.length, pins.reduce((n, x) => n + x.stop.lat, 0) / pins.length]).addTo(map));
    }
  };
  if (me.group) map.off("moveend", me.group);
  me.group = group; map.on("moveend", group);
  const open = pin => {
    if (me.popup) me.popup.remove();
    me.open = pin; pin.marker.getElement().classList.add("is-open"); group();
    me.popup = new ml.Popup({ offset: 18, maxWidth: "260px", focusAfterOpen: false }).setLngLat(at(pin.stop)).setHTML(pin.html).addTo(map);
    me.popup.on("close", () => { pin.marker.getElement().classList.remove("is-open"); if (me.open === pin) { me.open = null; group(); } });
  };
  me.pins = stops.map(x => {
    const b = document.createElement("button"); b.type = "button"; b.className = "pin gl-pin"; b.title = x.stop.name; b.innerHTML = h`<i style="background:${x.color}">${x.label}</i>`.s;
    const pin = { ...x, marker: new ml.Marker({ element: b }).setLngLat(at(x.stop)).addTo(map) };
    b.setAttribute("aria-label", x.stop.name); b.addEventListener("click", e => {
      e.stopPropagation();
      // Touch areas of close pins overlap, so a tap goes to the pin whose centre is nearest. The keyboard has no position (detail 0).
      const far = q => { const r = q.marker.getElement().getBoundingClientRect(); return !r.width ? Infinity : Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY); };
      open(e.detail ? me.pins.reduce((a, q) => far(q) < far(a) ? q : a, pin) : pin);
    });
    return pin;
  });
  // Only move the map when it shows other places, so an edit elsewhere leaves your view alone.
  const view = JSON.stringify(stops.map(x => at(x.stop)));
  if (view !== me.view) {
    me.view = view;
    const box = new ml.LngLatBounds(); stops.forEach(x => box.extend(at(x.stop)));
    if (stops.length) map.fitBounds(box, { padding: { left: 72, top: 128, right: 40, bottom: 64 }, maxZoom: stops.length > 1 ? 16 : 14, pitch: 0, bearing: 0, duration: fresh ? 0 : 1100 }); else map.jumpTo({ center: [115, 15], zoom: 2 });
  }
  group();
  map.once("idle", () => { if (gl === me && vtGot === got && vtFailed > failed && el.isConnected) onFail(); });
  return {
    remove() { if (gl !== me) return; clearTimeout(me.timer); me.timer = setTimeout(() => { if (gl === me && !me.box.isConnected) dropGl(); }, 20000); },
    focus(stop) { const pin = me.pins.find(p => p.stop.id === stop.id); map.flyTo({ center: at(stop), zoom: Math.max(16, map.getZoom()), speed: 1.6 }); if (pin) open(pin); },
    here(lat, lng) {
      if (me.dot) me.dot.remove();
      const i = document.createElement("i"); i.className = "me-dot"; i.title = "You are here";
      me.dot = new ml.Marker({ element: i }).setLngLat([lng, lat]).addTo(map); map.flyTo({ center: [lng, lat], zoom: 15, speed: 1.6 });
    }
  };
}
