import {
  cents, isUnknownMerchant, matchEvidence, reconcileCapture, uid, validDate,
} from "./ledger.js";
import { reference } from "./reference.js";

function normalize(raw) {
  const { date, time, platform, source, type, capturedAt } = raw;
  if (typeof date !== "string" || typeof time !== "string" ||
      !validDate(date) || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time))
    throw Error("交易日期或时间无效");
  if (typeof platform !== "string" || !platform.trim() ||
      !["notification", "accessibility"].includes(source) ||
      !["expense", "income"].includes(type))
    throw Error("交易平台、来源或方向无效");
  if (!["number", "string"].includes(typeof raw.amount) || cents(raw.amount) <= 0)
    throw Error("交易金额无效");
  const fields = {};
  for (const key of ["merchant", "external", "session", "pageId", "reason", "confidence", "eventKey"]) {
    if (raw[key] != null && typeof raw[key] !== "string")
      throw Error("交易字段格式异常");
    fields[key] = raw[key]?.trim() || "";
  }
  if (!fields.confidence)
    fields.confidence = source === "notification" ? "low" : "high";
  if (!["high", "low"].includes(fields.confidence)) throw Error("可信度无效");
  if (isUnknownMerchant(fields.merchant)) fields.merchant = "未知商户";
  return {
    ...fields, date, time, platform, type, source, amount: Number(raw.amount),
    capturedAt: Number.isSafeInteger(capturedAt) ? capturedAt : undefined,
  };
}

function replayKey(event) {
  return event.eventKey && JSON.stringify([event.platform, event.source, event.eventKey]);
}

export function captureChanges(incoming, data, digests = new Map()) {
  const rows = data.transactions.map((row) => digests.has(row.external)
    ? { ...row, externalDigest: digests.get(row.external) } : row);
  const ids = new Set(rows.map((row) => row.id));
  const seen = new Set(data.events.map((event) => event.id));
  const replays = new Map();
  const removed = [];
  for (const event of data.events) {
    if (event.eventKey) replays.set(replayKey(event), event.transactionId);
    if (event.transactionId && !ids.has(event.transactionId)) removed.push(event);
  }
  const changes = [];
  for (const raw of incoming) {
    const id = raw?.id;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    let capture;
    try {
      if (typeof raw.queueError === "string" && raw.queueError) throw Error(raw.queueError);
      capture = normalize(raw);
    } catch (error) {
      changes.push(["events", { id, queueError: error.message }, "add"]);
      continue;
    }
    const key = replayKey(capture);
    const deleted = removed.find((event) => matchEvidence(event, capture) === "strong");
    // 2.0 used the native event ID as the ledger primary key.
    let transactionId = ids.has(id) ? id : replays.get(key) || deleted?.transactionId;
    if (!transactionId) {
      const row = reconcileCapture({ ...capture, id: uid() }, rows);
      transactionId = row.id;
      const index = rows.findIndex((item) => item.id === transactionId);
      if (index === -1) {
        rows.push(row);
        ids.add(transactionId);
      } else rows[index] = row;
      changes.push(["transactions", row, index === -1 ? "add" : "put"]);
    }
    if (key) replays.set(key, transactionId);
    const { platform, source, eventKey, external, session, pageId, capturedAt, type } = capture;
    changes.push(["events", {
      id, transactionId, platform, source, eventKey, external, session, pageId,
      capturedAt, type, cents: cents(capture.amount),
    }, "add"]);
  }
  return changes;
}

export async function syncCaptures(incoming, { commit, getAll, refresh, acknowledge, warn }) {
  if (!incoming.length) return;
  const digests = new Map();
  if (incoming.some((raw) => typeof raw?.external === "string" && raw.external.includes(":sha256:"))) {
    const rows = await getAll("transactions");
    const legacy = new Set(rows.filter((row) => !row.externalDigest)
      .map((row) => row.external)
      .filter((value) => typeof value === "string" && value && !value.includes(":sha256:")));
    await Promise.all([...legacy].map(async (value) => digests.set(value, await reference(value))));
  }
  let changes;
  await commit((data) => {
    changes = captureChanges(incoming, data, digests);
    return changes;
  });
  const errors = changes.filter(([name, value]) => name === "events" && value.queueError);
  const ids = incoming.map((raw) => raw?.id).filter((id) => typeof id === "string" && id);
  if (errors.length || ids.length !== incoming.length)
    warn("自动记账异常：" + (errors[0]?.[1].queueError || "缺少事件编号") + "，请核对支付账单");
  await refresh();
  if (ids.length) await acknowledge({ ids });
}
