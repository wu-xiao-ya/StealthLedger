export const platform = {
  wechat: "微信",
  alipay: "支付宝",
  cash: "现金",
  manual: "手动",
};
import { guessCategoryFromMerchant } from "../constants/categories.js";
export const pad = (n) => String(n).padStart(2, "0");
export const localDay = (d = new Date()) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
export const uid = () => crypto.randomUUID();
export const kinds = {
  expense: "支出",
  income: "收入",
  transfer: "转账",
  repay: "还款",
  refund: "退款",
};
export const cents = (value) => {
  if (!/^-?\d{1,11}(\.\d{1,2})?$/.test(String(value).trim()))
    throw Error("金额最多两位小数");
  return Math.round(Number(value) * 100);
};
export const amount = (t) => t.cents ?? Math.round(Number(t.amount) * 100);
export const money = (c) =>
  (c / 100).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const sum = (list, get = amount) =>
  list.reduce((total, t) => total + get(t), 0);
export const booked = (t) => !t.pending;
export function totals(list) {
  let expense = 0,
    income = 0,
    refund = 0;
  for (const t of list.filter(booked)) {
    if (t.type === "expense") expense += amount(t);
    if (t.type === "refund") refund += amount(t);
    if (t.type === "income") income += amount(t);
  }
  return {
    expense: expense - refund,
    income,
    refund,
    net: income + refund - expense,
  };
}
export function balance(a, list) {
  return (
    a.opening +
    sum(list.filter(booked), (t) => {
      const sign = ["income", "refund"].includes(t.type) ? 1 : -1;
      return (
        (t.account === a.id ? sign * amount(t) : 0) +
        (t.to === a.id ? amount(t) : 0)
      );
    })
  );
}
export function validate(t, rows, accounts) {
  if (
    !Object.hasOwn(kinds, t.type) ||
    !Number.isSafeInteger(amount(t)) ||
    amount(t) <= 0 ||
    !validDate(t.date)
  )
    throw Error("请检查类型、日期和金额");
  if (t.account && !accounts.some((a) => a.id === t.account))
    throw Error("账户不存在");
  if (["transfer", "repay"].includes(t.type)) {
    if (
      !t.account ||
      !t.to ||
      t.account === t.to ||
      !accounts.some((a) => a.id === t.to && (t.type !== "repay" || a.debt))
    )
      throw Error("请选择不同的账户，还款需选择负债账户");
  } else if (t.to) throw Error("非转账记录不能有目标账户");
  if (t.type === "refund") {
    const orig = rows.find(
      (r) => r.id === t.original && r.type === "expense" && booked(r),
    );
    if (!orig || t.date < orig.date) throw Error("请选择退款日之前的原消费");
    if (
      amount(t) +
        sum(
          rows.filter(
            (r) => r.id !== t.id && r.original === orig.id && booked(r),
          ),
        ) >
      amount(orig)
    )
      throw Error("累计退款超过原支出");
  }
  const children = rows.filter((r) => t.id && r.original === t.id && booked(r));
  if (
    children.length &&
    (t.type !== "expense" ||
      sum(children) > amount(t) ||
      children.some((r) => r.date < t.date))
  )
    throw Error("请先调整关联退款");
}
export function validDate(s) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) && localDay(new Date(s + "T12:00:00")) === s
  );
}
export function nextDate(date, anchor) {
  const d = new Date(date + "T12:00:00");
  d.setMonth(d.getMonth() + 2, 0);
  d.setDate(Math.min(anchor, d.getDate()));
  return localDay(d);
}
export function candidate(raw, rows) {
  const t = {
    ...raw,
    cents: cents(raw.amount),
    category:
      raw.type === "income"
        ? "other_income"
        : guessCategoryFromMerchant(raw.merchant || ""),
  };
  const same = rows.find(
    (r) =>
      r.date === t.date &&
      amount(r) === t.cents &&
      r.type === t.type &&
      (r.platform === t.platform || r.plan || t.plan) &&
      (r.plan ||
        t.plan ||
        Math.abs(
          Date.parse(r.date + "T" + r.time) - Date.parse(t.date + "T" + t.time),
        ) <= 120000),
  );
  if (
    same ||
    t.source === "notification" ||
    t.source === "clipboard" ||
    t.merchant === "unknown" ||
    !validDate(t.date)
  ) {
    t.pending = same ? "疑似重复" : "待核对";
    t.match = same?.id;
  }
  return t;
}
export function due(plan, rows) {
  const id = "period:" + plan.id + ":" + plan.next;
  const t = {
    ...plan.entry,
    id,
    date: plan.next,
    plan: plan.id,
    source: "plan",
  };
  if (
    rows.some(
      (r) =>
        r.date === t.date &&
        amount(r) === amount(t) &&
        r.type === t.type &&
        (!r.account || r.account === t.account),
    )
  )
    t.pending = "疑似重复";
  return [
    ["transactions", t, "add"],
    ["plans", { ...plan, next: nextDate(plan.next, plan.anchor) }],
  ];
}
