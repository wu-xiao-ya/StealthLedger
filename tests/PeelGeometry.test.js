import test from "node:test";
import assert from "node:assert/strict";
import { fold, gesture, releaseTarget } from "../src/components/PeelGeometry.js";

test("opposite vertical drags rotate the crease without changing travel", () => {
  const up = gesture(-132, -94, 320);
  const down = gesture(-132, 94, 320);
  assert.equal(up.angle, -down.angle);
  assert.ok(up.angle > 0);
  assert.equal(up.progress, down.progress);
  assert.equal(gesture(70, 0, 320).progress, 0);
  assert.equal(gesture(-380, 18, 320).progress, 1);
  assert.ok(gesture(-50, -94, 320).progress < up.progress);
});

test("every card corner starts covered and ends exposed at all drag angles", () => {
  for (const angle of [-1.21, -.5, 0, .5, 1.21]) {
    const start = fold(370, 216, 0, angle);
    const end = fold(370, 216, 1, angle);
    assert.equal(start.radius, 0);
    assert.equal(end.radius, 0);
    for (const x of [0, 370]) {
      for (const y of [0, 216]) {
        const projection = start.nx * x + start.ny * y;
        assert.ok(projection <= start.edge + 1e-9);
        assert.ok(projection >= end.edge - 1e-9);
      }
    }
    const middle = fold(370, 216, .5, angle);
    assert.ok(middle.radius > 0);
    assert.ok(Math.abs(middle.edge - (start.edge + end.edge) / 2) < 1e-9);
  }
});

test("release momentum can complete a flick or retract a reversed drag", () => {
  assert.equal(releaseTarget(.35, 0), 0);
  assert.equal(releaseTarget(.35, .002), 1);
  assert.equal(releaseTarget(.65, 0), 1);
  assert.equal(releaseTarget(.65, -.002), 0);
  assert.equal(releaseTarget(0, 1), 0);
  assert.equal(releaseTarget(1, -1), 1);
});
