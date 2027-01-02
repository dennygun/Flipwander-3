/* Motion you can touch: springs that start from what is on screen, keep the finger's speed, and can be caught again. */
"use strict";
(function (root) {
  /** Where something let go at this speed (px/s) would come to rest, the way scrolling slows down. */
  const project = (velocity, rate = .998) => velocity / 1000 * rate / (1 - rate);
  /** Past an edge the page follows less and less, instead of stopping dead. */
  const rubberband = (over, size, k = .55) => over * size * k / (size + k * Math.abs(over));
  /** One step of a spring. damping 1 never overshoots; response is how quickly it gets there, in seconds. */
  function springStep(s, target, dt, damping, response) {
    const w = 2 * Math.PI / response;
    for (let left = dt; left > 0; left -= .004) {
      const step = Math.min(left, .004);
      s.v += (w * w * (target - s.x) - 2 * damping * w * s.v) * step;
      s.x += s.v * step;
    }
    return s;
  }
  /** A value that moves. to() may be called at any moment and carries on from the current place and speed. */
  function spring(x, draw) {
    const s = { x, v: 0 };
    let frame = 0, last = 0, goal = x, how = {}, rest = .5;
    const stop = () => { cancelAnimationFrame(frame); frame = 0; };
    const tick = now => {
      // The first frame is an ordinary one, however long it took to prepare, so nothing starts with a jump.
      springStep(s, goal, last ? Math.min(.064, Math.max(0, now - last) / 1000) : .016, how.damping, how.response);
      last = now;
      if (how.until ? how.until(s.x) : Math.abs(s.x - goal) < rest && Math.abs(s.v) < rest * 20) { frame = 0; s.x = goal; s.v = 0; draw(goal); if (how.done) how.done(); return; }
      draw(s.x); frame = requestAnimationFrame(tick);
    };
    return {
      get x() { return s.x; }, get v() { return s.v; }, get moving() { return frame !== 0; },
      set(v) { stop(); s.x = v; s.v = 0; draw(v); },
      stop,
      to(target, { velocity = s.v, damping = 1, response = .35, precision = .5, until = null, done = null } = {}) {
        stop(); goal = target; rest = precision; how = { damping, response, until, done }; s.v = velocity;
        if (document.hidden) { s.x = target; s.v = 0; draw(target); if (done) done(); return; }
        last = 0; frame = requestAnimationFrame(tick);
      }
    };
  }
  /** Speed of a finger over its last tenth of a second, in px/s. */
  function speedometer() {
    let points = [];
    return {
      add(x, y, t) { points.push({ x, y, t }); points = points.filter(p => t - p.t <= 100); },
      read(t) {
        const a = points[0], b = points[points.length - 1];
        // A finger that rested before letting go throws nothing.
        if (!a || b.t - a.t < 8 || t - b.t > 80) return { x: 0, y: 0 };
        return { x: (b.x - a.x) / (b.t - a.t) * 1000, y: (b.y - a.y) / (b.t - a.t) * 1000 };
      }
    };
  }
  const api = { project, rubberband, springStep, spring, speedometer };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Motion = api;
})(typeof window !== "undefined" ? window : globalThis);

if (typeof document !== "undefined") {
  // iPhones only show the pressed look when the page listens for touches.
  document.addEventListener("touchstart", () => {}, { passive: true });
  const edge = () => document.documentElement.classList.toggle("is-scrolled", scrollY > 6);
  addEventListener("scroll", edge, { passive: true });
  // The largest accessibility sizes would leave room for three words a line, so text stops growing at 23px.
  const textSize = () => {
    const root = document.documentElement;
    root.style.fontSize = "";
    if (parseFloat(getComputedStyle(root).fontSize) > 23) root.style.fontSize = "23px";
    root.classList.toggle("is-large-text", parseFloat(getComputedStyle(root).fontSize) >= 21);
  };
  textSize();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) textSize(); });
}
/** A short tap you can feel, on phones that allow it. Only for things that land: a stamp, a dropped card. */
const thud = () => { try { if (navigator.vibrate) navigator.vibrate(10); } catch (e) {} };

let lastPress = null;
if (typeof document !== "undefined") document.addEventListener("pointerdown", e => { lastPress = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);

/**
 * Brings a dialog in and lets it leave the same way. On phones it is a sheet that rises from the bottom and can be pulled
 * down; on wide screens it grows out of the button that opened it.
 */
function presentDialog(el, { onPull, mayLeave }) {
  const calm = calmMotion(), sheet = matchMedia("(max-width: 719px)").matches;
  if (calm) return { leave() {} };
  // The journey menu is the bar itself, grown: its foot stays where the bar is and its top moves.
  const bar = $("#bottom"), grow = sheet && el.classList.contains("menu") && bar.offsetWidth > bar.offsetHeight ? bar.offsetHeight : 0;
  const size = () => sheet ? (el.offsetHeight || innerHeight) - grow : 100;
  const look = (node, scrim, y) => {
    const p = Math.max(0, Math.min(1, y / size0));
    if (grow) {
      node.style.transform = y ? "translateY(" + y.toFixed(2) + "px)" : ""; node.style.clipPath = y > 0 ? "inset(0 0 " + y.toFixed(2) + "px round 32px)" : "";
      node.firstElementChild.style.opacity = p ? Math.max(0, 1 - p * 1.3) : ""; if (scrim) node.style.opacity = Math.min(1, (1 - p) * 5);
    } else if (sheet) node.style.transform = y ? "translateY(" + y.toFixed(2) + "px)" : "";
    else { node.style.transform = y ? "scale(" + (1 - p * .08).toFixed(4) + ")" : ""; node.style.opacity = y ? 1 - p : ""; }
    if (scrim) scrim.style.opacity = 1 - p; else node.style.setProperty("--shown", (1 - p).toFixed(3));
  };
  let size0 = size(), gone = false;
  if (!sheet && lastPress && performance.now() - lastPress.t < 1000) {
    const r = el.getBoundingClientRect();
    el.style.transformOrigin = (lastPress.x - r.left) + "px " + (lastPress.y - r.top) + "px";
  }
  const move = Motion.spring(size0, y => look(el, null, y));
  look(el, null, size0);
  move.to(0, { response: sheet ? .38 : .28 });
  if (sheet) pullDown(el, move, () => { size0 = size(); return size0; }, () => { gone = true; onPull(); }, () => { if (mayLeave()) return true; onPull(); return false; });
  return {
    /** The dialog itself is finished at once, so nothing waits. A lookalike carries on from where it was. */
    leave() {
      move.stop();
      if (gone || document.hidden) return;
      const scrim = document.createElement("div"), ghost = document.createElement("div"), body = $(".dlg-body", el), top = body ? body.scrollTop : 0, r = el.getBoundingClientRect();
      size0 = size();
      scrim.className = "ghost-scrim"; ghost.className = el.className + " ghost"; ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
      ghost.append(...[...el.childNodes].map(n => n.cloneNode(true)));
      const from = $$("input:not([type=file]), textarea, select", el);
      $$("input:not([type=file]), textarea, select", ghost).forEach((x, i) => { x.value = from[i].value; x.checked = from[i].checked; });
      const pics = $$("img", el); $$("img", ghost).forEach((x, i) => x.replaceWith(pics[i]));
      $$("*", ghost).forEach(x => { for (const a of [...x.attributes]) if (a.name === "id" || a.name === "name" || a.name.startsWith("data-")) x.removeAttribute(a.name); });
      Object.assign(ghost.style, { transformOrigin: el.style.transformOrigin, height: el.offsetHeight + "px", width: el.offsetWidth + "px", ...(sheet ? {} : { left: (innerWidth - el.offsetWidth) / 2 + "px", top: (innerHeight - el.offsetHeight) / 2 + "px" }) });
      if (!openDialogs.length) document.body.append(scrim);
      document.body.append(ghost);
      if ($(".dlg-body", ghost)) $(".dlg-body", ghost).scrollTop = top;
      const out = Motion.spring(move.x, y => look(ghost, scrim, y)), end = () => { scrim.remove(); ghost.remove(); };
      look(ghost, scrim, move.x);
      out.to(size0, { velocity: Math.max(0, move.v), response: sheet ? .32 : .22, until: y => y >= size0 * .985, done: end });
    }
  };
}
/** Pull a sheet down by its top, or by its contents once they are scrolled to the start. It can be caught while it moves. */
function pullDown(el, move, measure, onGone, mayLeave) {
  let start = null, on = false, speed = null, base = 0, height = 0;
  el.addEventListener("touchstart", e => {
    start = null;
    if (e.touches.length !== 1 || e.target.closest("textarea, input[type=range], [data-grip], canvas, .map")) return;
    const t = e.touches[0], scroller = e.target.closest(".dlg-body");
    start = { x: t.clientX, y: t.clientY, scroller };
    speed = Motion.speedometer(); speed.add(t.clientX, t.clientY, e.timeStamp);
    height = measure();
    // Caught in flight: it stops under the finger straight away.
    on = move.moving && move.x > 4;
    if (on) { move.stop(); base = move.x; }
  }, { passive: true });
  el.addEventListener("touchmove", e => {
    if (!start) return;
    const t = e.touches[0], dx = t.clientX - start.x, dy = t.clientY - start.y;
    speed.add(t.clientX, t.clientY, e.timeStamp);
    if (!on) {
      if (Math.hypot(dx, dy) < 8) return;
      const canPull = Math.abs(dy) > Math.abs(dx) && (!start.scroller || dy > 0 && start.scroller.scrollTop <= 0);
      if (!canPull || !e.cancelable) { start = null; return; }
      on = true; base = move.x; start.y = t.clientY;
      if (document.activeElement && el.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) document.activeElement.blur();
    }
    if (e.cancelable) e.preventDefault();
    const y = base + t.clientY - start.y;
    move.set(y < 0 ? Motion.rubberband(y, height) : y);
  }, { passive: false });
  const end = e => {
    if (!start || !on) { start = null; return; }
    start = null; on = false;
    const v = e.type === "touchcancel" ? 0 : speed.read(e.timeStamp).y, landing = move.x + Motion.project(v);
    // With unsaved changes the sheet comes back up while the question is asked.
    if (landing > Math.min(height / 2, 280) && mayLeave()) move.to(height, { velocity: Math.max(v, 300), response: .3, until: y => y >= height * .985, done: onGone });
    else move.to(0, { velocity: v, damping: Math.abs(v) > 100 ? .8 : 1, response: .3 });
  };
  el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
}
