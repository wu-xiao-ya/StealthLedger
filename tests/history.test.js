import test from "node:test";
import assert from "node:assert/strict";
import {
  checkSnapshot,
  decisionChanges,
  previewTotals,
  scanHistory,
} from "../src/services/history.js";
import { captureChanges } from "../src/services/captures.js";

const first = {
  id: "a",
  platform: "wechat",
  type: "expense",
  date: "2025-04-02",
  time: "23:59:59",
  merchant: "未知商户",
  amount: 30,
  source: "accessibility",
};
const second = {
  ...first,
  id: "b",
  source: "notification",
  merchant: "茶馆",
  time: "23:59:59",
  pending: "疑似重复",
};
const merge = { id: "b", action: "merge", targetId: "a" };
const book = { id: "b", action: "book" };
function fixture(...rows) {
  return {
    transactions: rows,
    accounts: [],
    events: [{ id: "b" }, { id: "c", transactionId: "b" }],
  };
}

test("history scan, selection and cancellation leave original records untouched", () => {
  const untouched = { ...second, id: "other", amount: 55 };
  const data = fixture(first, second, untouched);
  const original = structuredClone(data);
  assert.equal(scanHistory(data).length, 2);
  assert.deepEqual(decisionChanges(data, []), []);
  assert.deepEqual(previewTotals(data.transactions, []), {
    count: 1,
    expense: 3000,
  });
  assert.deepEqual(previewTotals(data.transactions, [book]), {
    count: 2,
    expense: 6000,
  });
  const changes = decisionChanges(data, [book]);
  assert.equal(changes.length, 1);
  const booked = changes[0][1];
  assert.equal(booked.id, "b");
  assert.equal(booked.reviewed, true);
  assert.equal(booked.pending, false);
  assert.throws(() => decisionChanges(fixture(first, booked), [book]));
  assert.deepEqual(data, original);
});

test("same payment across midnight can merge and reassign legacy and newer event IDs", () => {
  const a = { ...first, external: "wx-id" };
  const b = {
    ...second,
    date: "2025-04-03",
    time: "00:10:00",
    pending: false,
    external: "wx-id",
  };
  const data = fixture(a, b);
  assert.equal(scanHistory(data)[0].matches[0].evidence, "strong");
  assert.deepEqual(previewTotals(data.transactions, [merge]), {
    count: 1,
    expense: 3000,
  });
  const changes = decisionChanges(data, [merge]);
  const events = changes.filter(([name]) => name === "events");
  assert.equal(events.length, 2);
  for (const [, event] of events) assert.equal(event.transactionId, "a");
  assert.deepEqual(changes.at(-2), ["transactions", "b", "delete"]);
  const target = changes.at(-1)[1];
  assert.equal(target.merchant, "茶馆");
  assert.deepEqual(target.sources, ["accessibility", "notification"]);
  assert.throws(() => decisionChanges(fixture(target), [merge]));
  assert.equal(
    scanHistory(fixture(a, { ...b, external: "different" })).length,
    0,
  );
});

test("merge stops for manual changes, amount conflict, refunds and stale preview", () => {
  const original = fixture(first, second);
  const refund = { ...first, id: "refund", type: "refund", original: "a" };
  for (const current of [
    fixture({ ...first, modified: 123 }, second),
    fixture(first, { ...second, note: "保留" }),
    fixture(
      { ...first, session: "page" },
      { ...second, session: "page", amount: 60 },
    ),
    fixture(first, second, refund),
  ]) {
    assert.throws(() => checkSnapshot(original, current), /账本已变化/);
    assert.throws(() => decisionChanges(current, [merge]));
  }
  assert.throws(() => checkSnapshot(original, { ...original, events: [] }));
  assert.throws(() => decisionChanges(original, [merge, book]));
  assert.throws(() =>
    decisionChanges(original, [{ ...merge, targetId: "unknown" }]),
  );
});

test("ignoring keeps event receipts and requires a pending payment", () => {
  const ignore = { id: "b", action: "ignore" };
  const ignored = { ...second, session: "session-b" };
  const changes = decisionChanges(fixture(first, ignored), [ignore]);
  assert.equal(changes[0][1].decision, "ignore");
  assert.deepEqual(changes.at(-1), ["transactions", "b", "delete"]);
  const replay = captureChanges([{ ...ignored, id: "later" }], {
    transactions: [first],
    events: [changes[0][1]],
  });
  assert.equal(
    replay.some(([table]) => table === "transactions"),
    false,
  );
  assert.throws(() =>
    decisionChanges(fixture(first, { ...second, pending: false }), [ignore]),
  );
});

test("multiple possible originals need explicit selection, including across midnight", () => {
  const third = { ...first, id: "d", time: "23:59:58" };
  const data = fixture(first, third, {
    ...second,
    date: "2025-04-03",
    time: "00:00:30",
  });
  assert.equal(scanHistory(data).at(-1).matches.length, 2);
  assert.throws(() => decisionChanges(data, [{ id: "b", action: "merge" }]));
  assert.equal(
    decisionChanges(data, [{ ...merge, targetId: "d" }]).at(-1)[1].id,
    "d",
  );
});
