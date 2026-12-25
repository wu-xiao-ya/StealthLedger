import test from "node:test";
import assert from "node:assert/strict";
import {
  draftAccount,
  merchantName,
  totals,
  balance,
  validate,
  candidate,
  due,
  nextDate,
  planOn,
  planLabel,
  cents,
} from "../src/services/ledger.js";
const cash = { id: "cash", opening: 10000 },
  card = { id: "card", opening: 0, debt: true };
const lunch = {
  id: "a",
  date: "2026-12-23",
  platform: "alipay",
  time: "12:00",
  account: "card",
  merchant: "餐厅",
  type: "expense",
  amount: 30,
};
const refund = { ...lunch, id: "b", original: "a", type: "refund", amount: 8 };
test("default unassigned receipts to the Alipay wallet only in the editor", () => {
  const accounts = [{ id: "a", name: "现金" }, { id: "b", name: "支付宝" }];
  assert.equal(draftAccount(undefined, accounts), "b");
  assert.equal(draftAccount({ ...lunch, account: "" }, accounts), "b");
  assert.equal(draftAccount({ type: "income", account: "a" }, accounts), "a");
  assert.equal(draftAccount({ type: "refund" }, accounts), "");
  assert.equal(draftAccount({}, accounts.slice(0, 1)), "");
});

test("empty and legacy merchant placeholders allow a category title", () => {
  for (const merchant of ["未知商户", " unknown ", "未知", " ", undefined]) {
    assert.equal(merchantName(merchant), "");
    assert.equal(candidate({ ...lunch, source: "import", merchant }, []).merchant, "");
  }
  assert.equal(merchantName(" 中转站 "), "中转站");
});

test("integer cents", () => {
  assert.equal(cents("0.29"), 29);
  assert.throws(() => cents("1.009"));
});
test("partial refund and card repayment do not double count", () => {
  const pay = {
    ...lunch,
    id: "c",
    type: "repay",
    account: "cash",
    to: "card",
    amount: 22,
  };
  const rows = [lunch, refund, pay];
  for (const r of rows) validate(r, rows, [cash, card]);
  assert.equal(totals(rows).expense, 2200);
  assert.equal(balance(cash, rows), 7800);
  assert.equal(balance(card, rows), 0);
  assert.throws(() => validate({ ...pay, to: "cash" }, rows, [cash, card]));
  assert.throws(() =>
    validate({ ...refund, id: "d", amount: 23 }, rows, [cash, card]),
  );
});
test("ambiguous same-price payment stays reviewable", () => {
  const second = candidate({ ...lunch, id: "second", time: "12:00:31" }, [
    lunch,
  ]);
  assert.equal(second.match, "a");
  assert.equal(totals([lunch, second]).expense, 3000);
  assert.equal(totals([lunch, { ...second, pending: false }]).expense, 6000);
});
test("month-end retains anchor and does not recreate deleted period", () => {
  assert.equal(nextDate("2024-01-31", 31), "2024-02-29");
  const [tx, plan] = due(
    { entry: lunch, id: "p", next: "2026-02-28", anchor: 31 },
    [],
  );
  assert.equal(plan[1].next, "2026-03-31");
  assert.notEqual(tx[1].id, due(plan[1], [])[0][1].id);
});
test("same day scheduled charge requires review", () => {
  assert.ok(
    due({ entry: lunch, id: "p", next: lunch.date, anchor: 23 }, [lunch])[0][1]
      .pending,
  );
});
test("new records with no ID do not own legacy rows", () => {
  validate({ ...refund, id: undefined }, [lunch], [card]);
  validate({ ...lunch, id: undefined, amount: 1 }, [lunch], [card]);
});

test("weekly plan keeps weekday, skips seven local days and never projects before start", () => {
  const plan = {
    id: "week",
    period: "weekly",
    next: "2026-12-31",
    anchor: 31,
    entry: lunch,
  };
  assert.equal(planLabel(plan.next, plan.period), "每周四");
  assert.equal(planOn(plan, "2026-12-24"), false);
  assert.equal(planOn(plan, "2027-01-14"), true);
  assert.equal(planOn(plan, "2027-01-15"), false);
  assert.equal(planOn({ ...plan, paused: true }, "2027-01-14"), false);
  const [tx, advanced] = due(plan, []);
  assert.equal(tx[1].date, plan.next);
  assert.equal(advanced[1].next, "2027-01-07");
  assert.equal(planOn(advanced[1], plan.next), false);
  assert.equal(due(advanced[1], [tx[1]])[1][1].next, "2027-01-14");
  assert.equal(nextDate("2024-02-22", 22, "weekly"), "2024-02-29");
  assert.equal(nextDate("2024-02-29", 29, "weekly"), "2024-03-07");
  assert.equal(nextDate("2026-03-06", 6, "weekly"), "2026-03-13");
  assert.equal(planLabel("2024-01-31"), "每月");
});
