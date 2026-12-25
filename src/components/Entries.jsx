import { useEffect, useRef, useState } from "react";
import { MatchInfo, PaymentInfo } from "./History";
import { CategoryGlyph } from "./CategoryGlyph";
import {
  checkSnapshot,
  decisionChanges,
  scanHistory,
} from "../services/history";
import { calculate, pressKey } from "../services/calculator";
import {
  Delete,
  Trash2,
  ChevronDown,
  ArrowLeftRight,
  ReceiptText,
  Pencil,
  Undo2,
  Plus,
  Minus,
  Equal,
  Check,
  X,
} from "lucide-react";
import {
  amount,
  draftAccount,
  merchantName,
  kinds,
  planLabel,
  localDay,
  uid,
  validate,
  totals,
  sum,
  platform,
} from "../services/ledger.js";
import "./entries.css";

function refundDraft(row, returned) {
  return {
    type: "refund",
    merchant: row.merchant,
    original: row.id,
    account: row.account,
    amount: (amount(row) - returned) / 100,
  };
}

function removeRow(ctx, row, snapshot, afterDelete) {
  ctx.run(async () => {
    if (ctx.rows.some((r) => r.original === row.id))
      throw Error("请先删除关联退款");
    if (!confirm("移除此记录？已生成的周期不会再次补记。")) return;
    await ctx.save((current) => {
      checkSnapshot(snapshot, current);
      return [["transactions", row.id, "delete"]];
    });
    afterDelete();
  });
}

function Receipt({ ctx, row, open, show }) {
  const gesture = useRef(null);
  const actions = useRef(null);
  const suppressClick = useRef(false);
  const category = ctx.category(row.category);
  const incoming = ["income", "refund"].includes(row.type);
  const account = ctx.account(row.account)?.name;
  const source = platform[row.platform] || (!account && "手动");
  const returned =
    open && !ctx.hidden
      ? sum(ctx.rows.filter((r) => r.original === row.id && !r.pending))
      : 0;

  function cancel() {
    clearTimeout(gesture.current?.timer);
    gesture.current = null;
  }
  useEffect(() => cancel, []);
  useEffect(() => {
    if (open) actions.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  function reveal() {
    cancel();
    suppressClick.current = true;
    if (ctx.hidden) return ctx.fail("请先显示金额再编辑账单");
    navigator.vibrate?.(12);
    show(row.id);
  }
  function begin(e) {
    if (e.button !== 0) return;
    cancel();
    suppressClick.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(reveal, 480),
    };
  }
  function move(e) {
    const start = gesture.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = Math.abs(e.clientY - start.y);
    if (dy > 14 && dy > Math.abs(dx)) return cancel();
    if (Math.abs(dx) > 8) clearTimeout(start.timer);
    if (dx < -38) reveal();
    if (dx > 38) {
      cancel();
      suppressClick.current = true;
      show(null);
    }
  }
  return (
    <div
      className="receipt"
      style={{ "--tint": category?.color || "var(--accent)" }}
    >
      <button
        className="receipt-row"
        aria-expanded={open}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => {
          e.preventDefault();
          reveal();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") reveal();
          if (e.key === "Escape") show(null);
        }}
        onClick={(e) => {
          if (e.detail && suppressClick.current) return;
          if (open) show(null);
          else ctx.edit(row);
        }}
      >
        <span className="receipt-main">
          <span className="mark">
            {row.to ? (
              <ArrowLeftRight size={19} />
            ) : (
              <CategoryGlyph category={category} size={20} />
            )}
          </span>
          <span className="receipt-label">
            <strong>{merchantName(row.merchant) || category?.name || kinds[row.type]}</strong>
            <small>
              {[row.date.slice(5), row.time?.slice(0, 5)].join(" ")} ·{" "}
              {[...new Set([source, account].filter(Boolean))].join(" · ")}
            </small>
          </span>
        </span>
        <span className="receipt-tail">
          <b className={incoming ? "positive" : ""}>
            {incoming ? "+" : row.to ? "" : "−"}
            {ctx.fmt(amount(row))}
          </b>
          <small>
            {row.pending ||
              (row.type === "refund" ? "退款 · " : "") +
                (category?.name || kinds[row.type])}
          </small>
        </span>
      </button>
      {open && !ctx.hidden && (
        <div className="receipt-actions" ref={actions}>
          <button onClick={() => ctx.edit(row)}>
            <Pencil size={16} />
            编辑
          </button>
          {!row.pending && row.type === "expense" && amount(row) > returned && (
            <button onClick={() => ctx.edit(refundDraft(row, returned))}>
              <Undo2 size={16} />
              退款
            </button>
          )}
          {!row.pending && (
            <button
              className="danger"
              onClick={() => removeRow(ctx, row, ctx.data, () => show(null))}
            >
              <Trash2 size={16} />
              删除
            </button>
          )}
          <button aria-label="收起操作" onClick={() => show(null)}>
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  );
}

export function Rows({ ctx, items }) {
  const [limit, more] = useState(50);
  const [active, show] = useState(null);
  return (
    <>
      {items.slice(0, limit).map((row) => (
        <Receipt
          key={row.id}
          ctx={ctx}
          row={row}
          open={active === row.id}
          show={show}
        />
      ))}
      {items.length > limit && (
        <button onClick={() => more(limit + 50)}>更多流水</button>
      )}
    </>
  );
}
export function Ticket({ ctx, date, items, expanded = false }) {
  const [open, toggle] = useState(expanded);
  const { expense, income } = totals(items);
  return (
    <article className="ticket">
      <button
        className="line"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <ReceiptText size={20} />
        <strong className="grow">
          {date === ctx.today ? "今天" : date.slice(5).replace("-", " / ")} · 周
          {"日一二三四五六"[new Date(date + "T12:00").getDay()]}
        </strong>
        <b>
          {expense ? "支出 " + ctx.fmt(expense) : "收入 " + ctx.fmt(income)}
        </b>
        <ChevronDown className={open ? "flip" : ""} size={18} />
      </button>
      {open && (
        <div className="unfold">
          <Rows ctx={ctx} items={items} />
          <footer className="line">
            <small className="grow">{items.length} 笔已入账</small>
            <small>净流量 {ctx.fmt(income - expense)}</small>
          </footer>
        </div>
      )}
    </article>
  );
}
export function Editor({ ctx, initial }) {
  const editor = useRef(null);
  const amountField = useRef(null);
  const { data, rows, run, save, close, edit, fmt } = ctx;
  const [t, set] = useState(() => ({
    type: "expense",
    date: localDay(),
    time: new Date().toTimeString().slice(0, 5),
    category: "food",
    note: "",
    ...initial,
    account: draftAccount(initial, data.accounts),
    merchant: merchantName(initial?.merchant),
  }));
  const [value, change] = useState(
    initial?.amount != null || initial?.cents != null
      ? String(amount(initial) / 100)
      : "",
  );
  const [period, setPeriod] = useState("monthly");
  const [mode, select] = useState(initial?.mode || "book");
  const patch = (obj) => set({ ...t, ...obj });
  const move = ["transfer", "repay"].includes(t.type);
  const refund = t.type === "refund";
  const original = rows.find((r) => r.id === t.original);
  const [snapshot] = useState(data);
  const [issue] = useState(
    () =>
      initial?.pending &&
      scanHistory(data).find((item) => item.row.id === initial.id),
  );
  function saveChecked(changes) {
    if (!initial?.id) return save(changes);
    return save((current) => {
      checkSnapshot(snapshot, current);
      return typeof changes === "function" ? changes(current) : changes;
    });
  }
  function resolvePending(action, targetId) {
    const merge = action === "merge";
    if (
      !confirm(
        merge
          ? "合并到所选原账，已入账金额不变？"
          : "忽略这条待核对记录，已入账金额不变？",
      )
    )
      return;
    run(
      async () => {
        await saveChecked((current) =>
          decisionChanges(current, [{ id: initial.id, action, targetId }]),
        );
        close();
      },
      merge ? "已合并" : "已忽略",
    );
  }
  const returned = sum(
    rows.filter((r) => r.original === t.id && t.id && !r.pending),
  );
  const accounts = data.accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name}
    </option>
  ));
  const selected = move
    ? null
    : ctx.category(refund ? original?.category : t.category);
  let preview = "";
  try {
    preview = fmt(calculate(value));
  } catch {
    // Incomplete expressions are valid while typing.
  }

  function press(key) {
    navigator.vibrate?.(8);
    try {
      change(pressKey(value, key));
      amountField.current?.animate?.(
        [
          { transform: "translateY(2px)", opacity: 0.75 },
          { transform: "none", opacity: 1 },
        ],
        {
          duration:
            ctx.options.still ||
            matchMedia("(prefers-reduced-motion: reduce)").matches
              ? 0
              : 150,
        },
      );
    } catch (error) {
      ctx.fail(error.message);
    }
  }
  function submit(again = false) {
    run(
      async () => {
        const c = calculate(value);
        const entry = {
          ...t,
          source: t.source || "manual",
          mode: undefined,
          merchant: merchantName(t.merchant) || selected?.name || kinds[t.type],
          cents: c,
          amount: c / 100,
          to: move ? t.to : "",
          original: refund ? t.original : "",
          pending: false,
          reviewed: !!t.id,
          match: undefined,
          matches: undefined,
          category: refund ? original?.category : move ? "" : t.category,
          modified: Date.now(),
        };
        if (mode === "book" && entry.date > localDay())
          throw Error("未来日期请使用周期计划");
        validate(entry, rows, data.accounts);
        if (mode === "book") {
          const changes = [
            [
              "transactions",
              { ...entry, id: t.id || uid() },
              t.id ? "put" : "add",
            ],
          ];
          if (t.id && t.type === "expense")
            for (const r of rows.filter((r) => r.original === t.id))
              changes.push(["transactions", { ...r, category: t.category }]);
          await saveChecked((current) => {
            validate(entry, current.transactions, current.accounts);
            return changes;
          });
        } else if (mode === "template")
          await save([["templates", { id: uid(), entry }]]);
        else
          await save([
            [
              "plans",
              {
                id: uid(),
                entry,
                period,
                anchor: Number(t.date.slice(-2)),
                next: t.date,
                auto: mode === "auto",
              },
            ],
          ]);
        if (again) {
          change("");
          patch({
            merchant: "",
            note: "",
            time: new Date().toTimeString().slice(0, 5),
          });
          editor.current?.closest(".sheet")?.scrollTo(0, 0);
        } else close();
      },
      mode === "book" ? "已入账" : "已保存",
    );
  }
  return (
    <div
      ref={editor}
      className="stack entry-editor"
      style={{ "--tint": selected?.color || "var(--accent)" }}
    >
      {t.pending && (
        <aside className="stack">
          <strong>{t.pending} · 尚未计入收支</strong>
          <PaymentInfo row={initial} ctx={ctx} />
          <small>
            {initial.reason ||
              (issue?.matches.length
                ? "请核对是否为独立交易"
                : "请核对金额、商户和收支方向")}
          </small>
          {issue?.matches.map((match) => (
            <div key={match.target.id}>
              <MatchInfo ctx={ctx} match={match} />
              {!match.blocked && (
                <button
                  onClick={() => resolvePending("merge", match.target.id)}
                >
                  合并到此原账 · 金额不变
                </button>
              )}
            </div>
          ))}
          {issue && !issue.blocked && (
            <button onClick={() => resolvePending("ignore")}>
              忽略 · 金额不变
            </button>
          )}
        </aside>
      )}
      <div className="segments entry-types">
        {Object.entries(kinds).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={t.type === id}
            onClick={() => {
              if (id === t.type) return;
              if (id === "refund") select("book");
              patch({
                type: id,
                category: id === "income" ? "other_income" : "other_expense",
              });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="entry-amount">
        <span key={value}>¥</span>
        <input
          aria-label="金额"
          ref={amountField}
          inputMode="decimal"
          className="number"
          value={value}
          placeholder="0.00"
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "=") {
              e.preventDefault();
              press("=");
            }
          }}
        />
        {/[+-]/.test(value) && preview && <output>= {preview}</output>}
      </div>
      <div className="pair">
        <input
          aria-label="商户"
          placeholder="商户或用途"
          maxLength={80}
          value={t.merchant}
          onChange={(e) => patch({ merchant: e.target.value })}
        />
        <input
          aria-label="备注"
          placeholder="备注"
          value={t.note || ""}
          onChange={(e) => patch({ note: e.target.value })}
        />
      </div>
      {refund ? (
        <select
          aria-label="关联原消费"
          value={t.original || ""}
          onChange={(e) => {
            const r = rows.find((r) => r.id === e.target.value);
            patch({
              original: r?.id,
              account: r?.account || "",
              merchant: merchantName(r?.merchant),
            });
          }}
        >
          <option value="">关联原消费</option>
          {rows
            .filter((r) => r.type === "expense" && r.id !== t.id && !r.pending)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.date} {merchantName(r.merchant)} {fmt(amount(r))}
              </option>
            ))}
        </select>
      ) : (
        !move && (
          <div className="entry-categories">
            {data.categories
              .filter(
                (c) => c.type === t.type && (!c.hidden || c.id === t.category),
              )
              .map((c) => (
                <button
                  key={c.id}
                  style={{ "--tint": c.color || "var(--accent)" }}
                  aria-pressed={c.id === t.category}
                  onClick={() => patch({ category: c.id })}
                >
                  <span className="mark">
                    <CategoryGlyph category={c} />
                  </span>
                  <span>{c.name}</span>
                </button>
              ))}
          </div>
        )
      )}
      <div className={move || (!t.id && !refund) ? "pair" : ""}>
        <select
          aria-label="账户"
          value={t.account || ""}
          onChange={(e) => patch({ account: e.target.value })}
        >
          <option value="">{move ? "转出账户" : "账户待分配"}</option>
          {accounts}
        </select>
        {move && (
          <select
            aria-label="目标账户"
            value={t.to || ""}
            onChange={(e) => patch({ to: e.target.value })}
          >
            <option value="">目标账户</option>
            {accounts}
          </select>
        )}
        {!t.id && !refund && (
          <select
            aria-label="记账方式"
            value={mode}
            onChange={(e) => select(e.target.value)}
          >
            <option value="book">记一笔</option>
            <option value="template">保存为快捷模板</option>
            <option value="remind">到期提醒</option>
            <option value="auto">到期打开应用自动入账</option>
          </select>
        )}
      </div>
      {(mode === "auto" || mode === "remind") && (
        <div className="segments" role="group" aria-label="重复周期">
          {["weekly", "monthly"].map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={period === key}
              onClick={() => setPeriod(key)}
            >
              {t.date
                ? planLabel(t.date, key)
                : key === "weekly"
                  ? "每周"
                  : "每月"}
            </button>
          ))}
        </div>
      )}
      <div className="pair">
        <input
          aria-label="日期"
          type="date"
          value={t.date}
          onChange={(e) => patch({ date: e.target.value })}
        />
        <input
          aria-label="时间"
          type="time"
          value={t.time?.slice(0, 5) || ""}
          onChange={(e) => patch({ time: e.target.value })}
        />
      </div>
      <div className="keypad">
        {"123+456-789=.0<".split("").map((key) => {
          const Icon = { "+": Plus, "-": Minus, "=": Equal, "<": Delete }[key];
          return (
            <button
              key={key}
              aria-label={
                { "+": "加", "-": "减", "=": "计算", "<": "退格" }[key]
              }
              onClick={() => press(key)}
            >
              {Icon ? <Icon size={21} /> : key}
            </button>
          );
        })}
        <button aria-label="清空金额" onClick={() => change("")}>
          C
        </button>
      </div>
      <div className="entry-actions">
        {t.id && (!issue || issue.blocked) && (
          <button
            aria-label="删除"
            className="danger"
            onClick={() => removeRow(ctx, t, snapshot, close)}
          >
            <Trash2 size={20} />
          </button>
        )}
        {!t.id && !refund && mode === "book" && (
          <button onClick={() => submit(true)}>再记一笔</button>
        )}
        <button className="primary" onClick={() => submit()}>
          <Check size={18} />
          {t.pending
            ? "确认独立入账 · " + kinds[t.type] + " " + preview
            : mode === "book"
              ? "完成"
              : "保存设置"}
        </button>
      </div>
      {t.id && (
        <small>
          来源：{platform[t.platform] || t.source || "手动"}{" "}
          {returned > 0 ? " · 已退 " + fmt(returned) : ""}
        </small>
      )}
      {t.id && !t.pending && t.type === "expense" && amount(t) > returned && (
        <button onClick={() => edit(refundDraft(t, returned))}>登记退款</button>
      )}
    </div>
  );
}
