import test from "node:test";
import assert from "node:assert/strict";
import { tracker, snapIndex } from "../src/motion.js";
test("only recent movement affects release velocity", () => {
  const t = tracker();
  t.push(350, 0);
  t.push(250, 50);
  assert.equal(t.velocity(), -2);
  t.push(250, 180);
  assert.equal(t.velocity(), 0);
  t.push(270, 200);
  assert.equal(t.velocity(), 1);
});
test("fling crosses stops, a slow drag lands on nearest stop", () => {
  const points = [140, 310, 500];
  assert.equal(snapIndex(points, 440, -2), 0);
  assert.equal(snapIndex(points, 440, 0), 2);
  assert.equal(snapIndex(points, 347, 0.02), 1);
  assert.equal(snapIndex(points, 145, 3), 2);
});
