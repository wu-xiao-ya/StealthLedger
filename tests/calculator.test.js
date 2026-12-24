import { test } from "node:test";
import assert from "node:assert/strict";
import { calculate, pressKey } from "../src/services/calculator.js";

test("decimal addition and subtraction use cents", () => {
  assert.equal(calculate("0.1+0.2-0.29"), 1);
  assert.equal(pressKey("10-3.15+0.2", "="), "7.05");
  assert.equal(calculate("99999999999.99"), 9999999999999);
  for (const invalid of ["", "1+", "-1", "1-2", "1.234", "99999999999.99+1"])
    assert.throws(() => calculate(invalid));
});

test("keypad handles leading decimals, changing signs and deletion", () => {
  assert.equal(pressKey("10+", "."), "10+0.");
  assert.equal(pressKey("10+", "-"), "10-");
  assert.equal(pressKey("10.29", "3"), "10.29");
  assert.equal(pressKey("10.29", "<"), "10.2");
});
