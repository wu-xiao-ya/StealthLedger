import test from "node:test";
import assert from "node:assert/strict";
import { captureChanges, syncCaptures } from "../src/services/captures.js";
import { booked, totals } from "../src/services/ledger.js";
import { reference } from "../src/services/reference.js";

const page = {
  date: "2026-12-23", time: "12:00:00", type: "expense", amount: 30,
  platform: "wechat", merchant: "甲餐厅", confidence: "high", source: "accessibility",
};
const notice = { ...page, source: "notification", confidence: "low" };
const order = { ...page, external: "wechat:synthetic" };
const alert = { ...notice, external: order.external };

function apply(data, changes) {
  for (const [name, value, action] of changes) {
    const index = data[name].findIndex((item) => item.id === value.id);
    if (action === "add") assert.equal(index, -1);
    if (index === -1) data[name].push(value);
    else data[name][index] = value;
  }
}

function replay(events, data = { transactions: [], events: [] }) {
  const incoming = events.map((event, i) => ({ id: String(i), ...event }));
  apply(data, captureChanges(incoming, data));
  return data;
}

function check({ transactions }, count, pending) {
  assert.equal(transactions.filter(booked).length, count);
  assert.equal(transactions.length, count + pending);
  assert.equal(totals(transactions).expense, count * 3000);
}

// Recorded against 1d39163: expense in cents and unresolved count, respectively.
const regressions = [
  ["notification first", [alert, order], [0, 2], 1],
  ["success first", [order, alert], [3000, 1], 1],
  ["different merchants", [page, { ...page, merchant: "乙餐厅" }], [3000, 1], 2],
  ["121 seconds later", [order, { ...order, time: "12:02:01" }], [6000, 0], 1],
  ["across midnight", [
    { ...order, time: "23:59:59" }, { ...order, date: "2026-12-24", time: "00:00:01" },
  ], [6000, 0], 1],
  ["late merchant", [{ ...order, merchant: "unknown" }, order], [0, 2], 1],
];
for (const [name, events, baseline, count] of regressions) {
  test(name + " (2.0 cents/pending: " + baseline.join("/") + ")", () => {
    for (const platform of ["wechat", "alipay"]) {
      const data = replay(events.map((event) => ({
        ...event, platform, external: event.external && platform + ":synthetic",
      })));
      check(data, count, 0);
      assert.equal(data.transactions[0].merchant, page.merchant);
      assert.equal(new Set(data.events.map((e) => e.transactionId)).size, count);
    }
  });
}

test("unknown merchants book immediately and refreshes enrich a single page", () => {
  const first = { ...page, pageId: "view", merchant: "unknown" };
  const data = replay([first]);
  check(data, 1, 0);
  assert.equal(data.transactions[0].merchant, "未知商户");
  const id = data.transactions[0].id;
  replay(Array.from({ length: 20 }, (_, i) => ({
    ...page, id: "refresh-" + i, pageId: first.pageId,
  })), data);
  check(data, 1, 0);
  assert.equal(data.transactions[0].id, id);
  assert.equal(data.transactions[0].category, "food");
});

test("independent sessions and orders count separately, ambiguous payments stay pending", () => {
  check(replay([{ ...page, session: "a" }, { ...page, session: "b" }]), 2, 0);
  const orders = [order, { ...order, external: "wechat:other" }];
  check(replay(orders), 2, 0);
  const data = replay([...orders, page]);
  check(data, 2, 1);
  assert.equal(data.transactions[2].matches.length, 2);
  assert.equal(data.transactions[2].match, undefined);
  check(replay([page, { ...page, pageId: "different-view" }]), 1, 1);
  check(replay([order, { ...order, amount: 35 }]), 1, 1);
});

test("only complementary evidence links a notification to one nearby payment", () => {
  check(replay([notice]), 0, 1);
  check(replay([{ ...notice, confidence: "high" }]), 1, 0);
  check(replay([notice, page]), 1, 0);
  check(replay([page, notice]), 1, 0);
  check(replay([notice, { ...page, time: "12:00:11" }]), 1, 1);
  check(replay([notice, { ...page, merchant: "unknown" }]), 1, 1);
  check(replay([page, page]), 1, 1);
});

test("preserve edits, event aliases and decisions after deletion", () => {
  const data = replay([{ ...order, eventKey: "original" }]);
  const edit = { merchant: "自定义", account: "card", category: "transport", note: "备注", modified: 1 };
  Object.assign(data.transactions[0], edit);
  replay([{ ...alert, id: "later" }], data);
  for (const [key, value] of Object.entries(edit)) assert.equal(data.transactions[0][key], value);
  data.transactions = [];
  replay([{ ...order, id: "new" }, { ...page, eventKey: "original", id: "again" }], data);
  check(data, 0, 0);
  assert.equal(data.events.length, 4);
});

test("legacy event IDs and CSV references survive upgrade", async () => {
  const data = { transactions: [{ ...order, id: "old", source: "import" }], events: [{ id: "v2" }] };
  replay([{ ...page, id: "v2" }], data);
  const external = await reference(order.external);
  await syncCaptures([{ ...page, id: "new", external }], {
    commit: (make) => apply(data, make(data)), getAll: (name) => data[name],
    refresh() {}, acknowledge() {},
  });
  check(data, 1, 0);
  assert.equal(data.events[1].transactionId, "old");
});

test("retry before commit and after commit, quarantine bad rows and acknowledge only the snapshot", async () => {
  const data = { transactions: [], events: [] };
  let queue = [
    { ...page, id: "first" }, { id: "bad", queueError: "损坏" },
    { ...page, id: "invalid", amount: "abc" }, { ...page, merchant: "乙店", id: "second" },
  ];
  const warnings = [];
  const sync = () => syncCaptures(queue.slice(), services);
  const services = {
    commit(make) { make(data); throw Error("write failed"); },
    warn: (message) => warnings.push(message),
    refresh() {},
    acknowledge() { throw Error("ack failed"); },
  };
  await assert.rejects(sync(), /write failed/);
  assert.equal(data.events.length, 0);
  services.commit = (make) => apply(data, make(data));
  await assert.rejects(sync(), /ack failed/);
  check(data, 2, 0);
  assert.equal(data.events.filter((e) => e.queueError).length, 2);
  assert.match(warnings[0], /损坏/);
  services.acknowledge = ({ ids }) => {
    queue = queue.filter((event) => !ids.includes(event.id));
  };
  const pending = sync();
  queue.push({ ...page, merchant: "丙店", id: "third" });
  await pending;
  assert.equal(queue.length, 1);
  await sync();
  check(data, 3, 0);
  assert.equal(queue.length, 0);
  assert.equal(data.events.length, 5);
});
