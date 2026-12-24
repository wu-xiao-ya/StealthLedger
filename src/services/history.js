import {
  amount,
  booked,
  isUnknownMerchant,
  localDay,
  matchEvidence,
  totals,
  validate,
} from "./ledger.js";

const payment = (row) => ["expense", "income"].includes(row.type);
const edited = (row) =>
  row.modified || row.reviewed || row.source === "manual" || row.plan;

function mergeIssue(row, target, linked, evidence) {
  if (
    evidence === "conflict" ||
    amount(row) !== amount(target) ||
    row.type !== target.type
  )
    return "金额或方向冲突，请补正";
  if (
    edited(row) ||
    edited(target) ||
    row.note ||
    (row.account && row.account !== target.account)
  )
    return "存在手动修改、周期账单或账户差异，请核对原账";
  if (
    linked.has(row.id) ||
    linked.has(target.id) ||
    row.original ||
    target.original
  )
    return "已关联退款，请核对原账";
  if (row.batch && target.batch !== row.batch)
    return "导入批次不同，请核对原账";
  return "";
}

function reviewKeys(row) {
  const keys = [JSON.stringify([row.date, row.type, amount(row)])];
  const time = Date.parse(row.date + "T" + row.time);
  if (Number.isFinite(time)) {
    const bucket = Math.floor(time / 120000);
    keys.push("time:" + bucket, "time:" + (bucket + 1));
  }
  if (row.external)
    keys.push("external:" + (row.externalDigest || row.external));
  if (row.session) keys.push("session:" + row.session);
  if (row.pageId) keys.push("page:" + row.pageId);
  return keys;
}

export function scanHistory({ transactions, accounts }) {
  const linked = new Set(transactions.map((r) => r.original).filter(Boolean));
  const index = new Map();
  const issues = [];
  const rows = transactions
    .filter(payment)
    .sort(
      (a, b) =>
        Number(!!a.pending) - Number(!!b.pending) ||
        (a.date + a.time).localeCompare(b.date + b.time),
    );
  for (const row of rows) {
    if (row.pending === "退款待关联") continue;
    const keys = reviewKeys(row);
    const candidates = new Set(keys.flatMap((key) => index.get(key) || []));
    const matches = [];
    for (const target of candidates) {
      const evidence = matchEvidence(row, target);
      if (evidence === "distinct") continue;
      matches.push({
        target,
        evidence,
        blocked: mergeIssue(row, target, linked, evidence),
      });
    }
    if (row.pending || (!row.reviewed && matches.length)) {
      let blocked = "";
      if (row.pending) {
        try {
          if (edited(row) || linked.has(row.id))
            throw Error("请核对已修改或关联的账单");
          if (row.date > localDay()) throw Error("未来日期请先补正");
          validate(row, transactions, accounts);
        } catch (error) {
          blocked = error.message;
        }
      }
      issues.push({ row, matches, blocked });
    }
    if (booked(row)) {
      for (const key of keys) {
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(row);
      }
    }
  }
  return issues;
}

export function checkSnapshot(before, current) {
  for (const key of ["transactions", "events", "accounts"]) {
    if (JSON.stringify(before[key]) !== JSON.stringify(current[key]))
      throw Error("账本已变化，请重新核对");
  }
}

export function decisionChanges(data, selections) {
  const issues = new Map(
    scanHistory(data).map((issue) => [issue.row.id, issue]),
  );
  const chosen = new Set(selections.map((s) => s.id));
  if (chosen.size !== selections.length)
    throw Error("同一笔只能选择一个处理方式");
  const changes = [];
  const merged = new Map();
  for (const { id, action, targetId } of selections) {
    const issue = issues.get(id);
    if (!issue) throw Error("请重新检查账单");
    const { row, matches, blocked } = issue;
    if (action === "merge") {
      const match = matches.find((m) => m.target.id === targetId);
      if (!match || chosen.has(targetId))
        throw Error("合并目标正在处理，请分次核对");
      if (match.blocked) throw Error(match.blocked);
      const target = merged.get(targetId) || match.target;
      if (["distinct", "conflict"].includes(matchEvidence(row, target)))
        throw Error("交易证据冲突，请分次核对");
      merged.set(targetId, {
        ...target,
        merchant:
          isUnknownMerchant(target.merchant) && !isUnknownMerchant(row.merchant)
            ? row.merchant
            : target.merchant,
        external: target.external || row.external,
        externalDigest: target.externalDigest || row.externalDigest,
        session: target.session || row.session,
        pageId: target.pageId || row.pageId,
        sources: [
          ...new Set(
            [
              target.source,
              ...(target.sources || []),
              row.source,
              ...(row.sources || []),
            ].filter(Boolean),
          ),
        ],
      });
    } else {
      if (!row.pending || blocked) throw Error(blocked || "仅可处理待核对记录");
      if (action === "book") {
        changes.push([
          "transactions",
          {
            ...row,
            pending: false,
            reviewed: true,
            modified: Date.now(),
            match: undefined,
            matches: undefined,
          },
        ]);
        continue;
      }
      if (action !== "ignore") throw Error("无效操作");
    }
    for (const event of data.events) {
      if ((event.transactionId ?? event.id) !== id) continue;
      // 旧版回执只有事件 ID。忽略时保留可识别重投的依据。
      const receipt = event.transactionId
        ? event
        : {
            platform: row.platform,
            type: row.type,
            cents: amount(row),
            session: row.session,
            pageId: row.pageId,
            external: row.externalDigest || row.external,
            source: row.source,
            eventKey: row.eventKey,
            ...event,
          };
      changes.push([
        "events",
        {
          ...receipt,
          transactionId: action === "merge" ? targetId : id,
          decision: action,
        },
      ]);
    }
    changes.push(["transactions", id, "delete"]);
  }
  for (const row of merged.values()) changes.push(["transactions", row]);
  return changes;
}

export function previewTotals(rows, selections) {
  const actions = new Map(selections.map((s) => [s.id, s.action]));
  const included = rows.filter((row) =>
    actions.has(row.id) ? actions.get(row.id) === "book" : booked(row),
  );
  return {
    count: included.length,
    expense: totals(
      included.map((row) => (row.pending ? { ...row, pending: false } : row)),
    ).expense,
  };
}
