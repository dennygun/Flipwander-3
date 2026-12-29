"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const M = require("../js/motion.js");
const run = (x, v, target, damping, response = .35) => { const s = { x, v }, seen = []; for (let i = 0; i < 90; i++) { M.springStep(s, target, 1 / 60, damping, response); seen.push(s.x); } return seen; };
test("a calm spring arrives without passing its target", () => {
  const path = run(100, 0, 0, 1);
  assert.ok(Math.min(...path) > -.5); assert.ok(Math.abs(path.at(-1)) < .1);
});
test("a flicked spring passes its target a little, then settles", () => {
  const path = run(100, -900, 0, .8);
  assert.ok(Math.min(...path) < -1); assert.ok(Math.abs(path.at(-1)) < .1);
});
test("a flick is projected forward, in its own direction", () => {
  assert.ok(Math.abs(M.project(1000) - 499) < 1); assert.ok(M.project(-500) < 0); assert.equal(M.project(0), 0);
});
test("pulling past an edge resists more and more", () => {
  const a = M.rubberband(50, 600), b = M.rubberband(100, 600), c = M.rubberband(5000, 600);
  assert.ok(a < 50 && b < 2 * a && c < 600); assert.equal(M.rubberband(-50, 600), -a);
});
test("a finger that stops before letting go has no speed", () => {
  const s = M.speedometer(); s.add(0, 0, 0); s.add(0, 40, 40);
  assert.equal(s.read(45).y, 1000); assert.equal(s.read(300).y, 0);
});
