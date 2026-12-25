import { useMemo, useState } from "react";
import { amount, kinds, merchantName, platform } from "../services/ledger";
import {
  checkSnapshot,
  decisionChanges,
  previewTotals,
  scanHistory,
} from "../services/history";

const sourceNames = {
  accessibility: "无障碍",
  notification: "通知",
  clipboard: "剪贴板",
  plan: "周期",
  import: "导入",
  manual: "手动",
};

export function PaymentInfo({ row, ctx }) {
  const merchant = merchantName(row.merchant);
  const sources = new Set([row.source, ...(row.sources || [])].filter(Boolean));
  return (
    <div className="payment-info">
      {merchant && merchant + " · "}{kinds[row.type]} {ctx.fmt(amount(row))}
      <small>
        {row.date} {row.time} · {platform[row.platform]}{" "}
        {[...sources].map((s) => sourceNames[s] || s).join("、")}{" "}
        {ctx.account(row.account)?.name} {ctx.category(row.category)?.name}
      </small>
    </div>
  );
}

export function MatchInfo({ ctx, match }) {
  const { target, evidence, blocked } = match;
  return (
    <div>
      <small>
        候选原账 ·{" "}
        {evidence === "strong"
          ? "交易号或支付会话一致"
          : evidence === "weak"
            ? "同额且时间相近，可能为独立付款"
            : "交易标识相同，金额或方向不同"}
      </small>
      <PaymentInfo row={target} ctx={ctx} />
      {blocked && <small className="danger">{blocked}</small>}
    </div>
  );
}

export function History({ ctx }) {
  const [snapshot, refresh] = useState(ctx.data);
  const [selected, select] = useState(new Map());
  const issues = useMemo(() => scanHistory(snapshot), [snapshot]);
  const errors = snapshot.events.filter((event) => event.queueError);
  const choices = [...selected.values()];
  const before = previewTotals(snapshot.transactions, []);
  const after = previewTotals(snapshot.transactions, choices);
  const summary =
    "已入账 " +
    before.count +
    " → " +
    after.count +
    " 笔，净支出 " +
    ctx.fmt(before.expense) +
    " → " +
    ctx.fmt(after.expense);
  function option(row, action, label, targetId) {
    const current = selected.get(row.id);
    return (
      <label className="line">
        <span className="grow">{label}</span>
        <input
          type="checkbox"
          checked={current?.action === action && current.targetId === targetId}
          onChange={(e) => {
            const next = new Map(selected);
            if (e.target.checked)
              next.set(row.id, { id: row.id, action, targetId });
            else next.delete(row.id);
            select(next);
          }}
        />
      </label>
    );
  }
  function apply() {
    if (
      !choices.length ||
      !confirm(summary + "\n确认修复所选 " + choices.length + " 笔？")
    )
      return;
    ctx.run(
      async () => {
        try {
          await ctx.save((current) => {
            checkSnapshot(snapshot, current);
            return decisionChanges(current, choices);
          });
        } catch (error) {
          if (error.message === "账本已变化，请重新核对") {
            await ctx.save([]);
            ctx.open("历史账单检查");
          }
          throw error;
        }
        ctx.close();
      },
      "已修复 " + choices.length + " 笔",
    );
  }
  return (
    <div className="stack">
      <small>仅检查本地流水和待核对记录。未采集的付款需手动补记。</small>
      <button
        onClick={() => {
          refresh(ctx.data);
          select(new Map());
        }}
      >
        重新检查
      </button>
      {!issues.length && <p>未发现需要修复的付款</p>}
      {errors.map((event) => (
        <small key={event.id}>采集异常 · {event.queueError}</small>
      ))}
      {issues.map(({ row, matches, blocked }) => (
        <aside className="stack" key={row.id}>
          <strong>
            {matches.length ? "疑似重复" : "可能漏计"} ·{" "}
            {row.pending || "已入账"}
          </strong>
          <PaymentInfo row={row} ctx={ctx} />
          {row.reason && <small>{row.reason}</small>}
          {matches.map((match) => (
            <div key={match.target.id}>
              <MatchInfo ctx={ctx} match={match} />
              {!match.blocked &&
                option(
                  row,
                  "merge",
                  row.pending
                    ? "合并到此原账 · 金额不变"
                    : "合并到此原账 · " +
                        kinds[row.type] +
                        "减少 " +
                        ctx.fmt(amount(row)),
                  match.target.id,
                )}
            </div>
          ))}
          {row.pending &&
            (blocked ? (
              <small>{blocked}</small>
            ) : (
              option(
                row,
                "book",
                "独立入账 · " +
                  kinds[row.type] +
                  "增加 " +
                  ctx.fmt(amount(row)),
              )
            ))}
          {row.pending && (
            <button
              onClick={() => {
                const current = ctx.rows.find((item) => item.id === row.id);
                if (current?.pending) ctx.edit(current);
                else ctx.fail("账本已变化，请重新检查");
              }}
            >
              核对或补正
            </button>
          )}
        </aside>
      ))}
      <strong aria-live="polite">{summary}</strong>
      <button className="primary" disabled={!choices.length} onClick={apply}>
        确认修复 {choices.length} 笔
      </button>
    </div>
  );
}
