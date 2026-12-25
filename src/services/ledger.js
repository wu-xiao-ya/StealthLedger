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
export function planLabel(date, period) {
  return period === "weekly"
    ? "每周" + "日一二三四五六"[new Date(date + "T12:00").getDay()]
    : "每月";
}

export function planOn(plan, date) {
  if (plan.paused || date < plan.next) return false;
  return plan.next === date || (plan.period === "weekly" &&
    new Date(date + "T12:00").getDay() === new Date(plan.next + "T12:00").getDay());
}

export function nextDate(date, anchor, period = "monthly") {
  const d = new Date(date + "T12:00:00");
  if (period === "weekly") {
    d.setDate(d.getDate() + 7);
    return localDay(d);
  }
  d.setMonth(d.getMonth() + 2, 0);
  d.setDate(Math.min(anchor, d.getDate()));
  return localDay(d);
}
export const isUnknownMerchant = (name) =>
  /^(unknown|未知商户|未知)?$/i.test(String(name ?? "").trim());

export const merchantName = (name) =>
  isUnknownMerchant(name) ? "" : name.trim();

export function draftAccount(entry, accounts) {
  if (entry?.account) return entry.account;
  if (!["expense", "income"].includes(entry?.type ?? "expense")) return "";
  return accounts.find((a) => a.name.trim() === platform.alipay)?.id ?? "";
}

const when = (t) => Date.parse(t.date + "T" + t.time);
export function matchEvidence(a, b) {
  const sameValue = a.type === b.type && amount(a) === amount(b);
  if (a.plan || b.plan)
    return sameValue && a.date === b.date ? "weak" : "distinct";
  if (a.platform !== b.platform) return "distinct";
  // A platform reference outranks a page session, including after midnight.
  if (a.external && b.external) {
    if (a.external !== b.external &&
        (a.externalDigest || a.external) !== (b.externalDigest || b.external))
      return "distinct";
    return sameValue ? "strong" : "conflict";
  }
  if (a.session && b.session) {
    if (a.session !== b.session) return "distinct";
    return sameValue ? "strong" : "conflict";
  }
  if (a.pageId && a.pageId === b.pageId)
    return sameValue ? "strong" : "conflict";
  if (!sameValue) return "distinct";
  if (
    !isUnknownMerchant(a.merchant) &&
    !isUnknownMerchant(b.merchant) &&
    String(a.merchant).trim() !== String(b.merchant).trim()
  ) return "distinct";
  return Math.abs(when(a) - when(b)) <= 120000 ? "weak" : "distinct";
}

function review(t, matches, reason) {
  t.pending = matches.length ? "疑似重复" : "待核对";
  t.reason = reason;
  if (matches.length === 1) t.match = matches[0].id;
  if (matches.length > 1) t.matches = matches.map((r) => r.id);
  return t;
}

export function candidate(raw, rows) {
  const t = {
    ...raw,
    merchant: merchantName(raw.merchant),
    cents: cents(raw.amount),
    category:
      raw.type === "income"
        ? "other_income"
        : guessCategoryFromMerchant(raw.merchant || ""),
  };
  const same = rows.filter((r) => booked(r) && matchEvidence(r, t) !== "distinct");
  if (same.length)
    return review(t, same, same.length > 1
      ? "有多笔相似流水，请选择原账或另记"
      : "已有相似流水，缺少独立付款证据");
  if (
    t.confidence === "low" ||
    (t.source === "notification" && t.confidence !== "high") ||
    t.source === "clipboard" ||
    !validDate(t.date)
  ) return review(t, [], t.reason || "交易信息不足，请核对金额和收支方向");
  return t;
}

export function reconcileCapture(raw, rows) {
  const matches = [];
  const similar = [];
  for (const row of rows) {
    const evidence = matchEvidence(row, raw);
    if (evidence === "weak") similar.push(row);
    if (evidence === "strong" || evidence === "conflict") matches.push(row);
  }
  if (!matches.length) {
    const [other] = similar;
    if (
      similar.length !== 1 ||
      isUnknownMerchant(raw.merchant) || isUnknownMerchant(other.merchant) ||
      other.plan || other.modified || other.reviewed ||
      (other.sources || [other.source]).length !== 1 ||
      !["notification", "accessibility"].includes(other.source) ||
      other.source === raw.source ||
      Math.abs(when(raw) - when(other)) > 10000
    ) return candidate(raw, similar);
    matches.push(other);
  }
  const [previous] = matches;
  if (matches.length > 1 || matchEvidence(previous, raw) === "conflict")
    return review(candidate(raw, []), matches, matches.length > 1
      ? "交易标识关联多笔流水，请核对原账"
      : "交易标识相同，但金额或收支方向不一致");

  const merged = {
    ...previous,
    external: previous.external || raw.external,
    session: previous.session || raw.session,
    pageId: previous.pageId || raw.pageId,
    sources: [...new Set([...(previous.sources || [previous.source]), raw.source])],
  };
  if (previous.modified || previous.reviewed || previous.source === "import")
    return merged;
  if (isUnknownMerchant(previous.merchant) && !isUnknownMerchant(raw.merchant)) {
    merged.merchant = raw.merchant;
    if (previous.category === "other_expense")
      merged.category = guessCategoryFromMerchant(raw.merchant);
  }
  if (raw.confidence === "high") {
    merged.confidence = "high";
    merged.reason = raw.reason;
    if (previous.pending) {
      delete merged.pending;
      delete merged.match;
      delete merged.matches;
      const remaining = rows.filter((r) =>
        booked(r) && matchEvidence(r, merged) === "weak");
      if (remaining.length)
        return review(merged, remaining, "已确认支付成功，仍需核对是否重复");
    }
  }
  return merged;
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
    ["plans", { ...plan, next: nextDate(plan.next, plan.anchor, plan.period) }],
  ];
}
