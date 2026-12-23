import { useState } from "react";
import {
  Utensils,
  ShoppingBag,
  TrainFront,
  Coffee,
  HeartPulse,
  House,
  GraduationCap,
  Gamepad2,
  Zap,
  Smartphone,
  Briefcase,
  Delete,
  Trash2,
  ChevronDown,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ReceiptText,
} from "lucide-react";
import {
  amount,
  cents,
  kinds,
  localDay,
  uid,
  validate,
  totals,
  sum,
  platform,
} from "../services/ledger.js";
const symbols = {
  food: Utensils,
  shopping: ShoppingBag,
  transport: TrainFront,
  entertainment: Gamepad2,
  health: HeartPulse,
  housing: House,
  education: GraduationCap,
  utilities: Zap,
  communication: Smartphone,
  salary: Briefcase,
};
export function Rows({ ctx, items }) {
  const [limit, more] = useState(50);
  const { edit, category, account, fmt } = ctx;
  return (
    <>
      {items.slice(0, limit).map((t) => {
        const incoming = ["income", "refund"].includes(t.type);
        const Icon =
          (/咖啡/.test(t.merchant) ? Coffee : symbols[t.category]) ||
          (incoming ? ArrowDownLeft : t.to ? ArrowLeftRight : ArrowUpRight);
        return (
          <button className="line" key={t.id} onClick={() => edit(t)}>
            <span
              className="mark"
              style={{
                "--tint": category(t.category)?.color || "var(--accent)",
              }}
            >
              <Icon size={18} />
            </span>
            <span className="grow">
              {t.merchant || kinds[t.type]}
              <small>
                {t.pending || category(t.category)?.name || kinds[t.type]} ·{" "}
                {account(t.account)?.name || platform[t.platform] || "未分配"} ·{" "}
                {t.date.slice(5)} {t.time?.slice(0, 5)}
              </small>
            </span>
            <b className={incoming ? "positive" : ""}>
              {incoming ? "+" : t.to ? "" : "−"}
              {fmt(amount(t))}
            </b>
          </button>
        );
      })}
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
  const { data, rows, run, save, close, edit, fmt } = ctx;
  const [t, set] = useState({
    type: "expense",
    date: localDay(),
    time: new Date().toTimeString().slice(0, 5),
    category: "food",
    account: "",
    merchant: "",
    note: "",
    ...initial,
  });
  const [value, change] = useState(
    initial?.amount != null ? String(amount(initial) / 100) : "",
  );
  const [mode, select] = useState(initial?.mode || "book");
  const patch = (obj) => set({ ...t, ...obj });
  const move = ["transfer", "repay"].includes(t.type);
  const refund = t.type === "refund";
  const original = rows.find((r) => r.id === t.original);
  const matched = rows.find((r) => r.id === t.match);
  const returned = sum(
    rows.filter((r) => r.original === t.id && t.id && !r.pending),
  );
  const accounts = data.accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name}
    </option>
  ));
  function submit() {
    run(
      async () => {
        const c = cents(value);
        const entry = {
          ...t,
          source: t.source || "manual",
          mode: undefined,
          merchant:
            (t.merchant || "").trim() ||
            ctx.category(t.category)?.name ||
            kinds[t.type],
          cents: c,
          amount: c / 100,
          to: move ? t.to : "",
          original: refund ? t.original : "",
          pending: false,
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
          await save(changes);
        } else if (mode === "template")
          await save([["templates", { id: uid(), entry }]]);
        else
          await save([
            [
              "plans",
              {
                id: uid(),
                entry,
                anchor: Number(t.date.slice(-2)),
                next: t.date,
                auto: mode === "auto",
              },
            ],
          ]);
        close();
      },
      mode === "book" ? "已入账" : "已保存",
    );
  }
  return (
    <div className="stack">
      {matched && t.pending && (
        <button
          onClick={() =>
            run(async () => {
              if (!confirm("将本条来源关联到已有流水，不重复计入？")) return;
              await save([
                [
                  "transactions",
                  {
                    ...matched,
                    external: matched.external || t.external,
                    sources: [...(matched.sources || []), t.source],
                    modified: Date.now(),
                  },
                ],
                ["transactions", t.id, "delete"],
              ]);
              close();
            }, "已合并")
          }
        >
          与已有流水合并
        </button>
      )}
      {t.pending && (
        <aside>
          {t.pending} ·{" "}
          {t.source === "notification"
            ? "通知"
            : t.source === "plan"
              ? "周期"
              : "支付记录"}
          {matched && (
            <p>
              已有：{matched.date} {matched.time} {matched.merchant}{" "}
              {fmt(amount(matched))}
            </p>
          )}
        </aside>
      )}
      <div className="segments">
        {Object.entries(kinds).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={t.type === id}
            onClick={() =>
              patch({
                type: id,
                category: id === "income" ? "other_income" : "other_expense",
              })
            }
          >
            {label}
          </button>
        ))}
      </div>
      <input
        aria-label="金额"
        inputMode="decimal"
        className="number"
        value={value}
        placeholder="0.00"
        onChange={(e) => change(e.target.value)}
      />
      <input
        aria-label="商户"
        placeholder="商户或用途"
        maxLength={80}
        value={t.merchant}
        onChange={(e) => patch({ merchant: e.target.value })}
      />
      {refund ? (
        <select
          aria-label="关联原消费"
          value={t.original || ""}
          onChange={(e) => {
            const r = rows.find((r) => r.id === e.target.value);
            patch({
              original: r?.id,
              account: r?.account || "",
              merchant: r?.merchant || "",
            });
          }}
        >
          <option value="">关联原消费</option>
          {rows
            .filter((r) => r.type === "expense" && r.id !== t.id && !r.pending)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.date} {r.merchant} {fmt(amount(r))}
              </option>
            ))}
        </select>
      ) : (
        !move && (
          <div className="chips">
            {data.categories
              .filter(
                (c) => c.type === t.type && (!c.hidden || c.id === t.category),
              )
              .map((c) => (
                <button
                  key={c.id}
                  aria-pressed={c.id === t.category}
                  onClick={() => patch({ category: c.id })}
                >
                  {c.name}
                </button>
              ))}
          </div>
        )
      )}
      <div className="pair">
        <select
          aria-label="账户"
          value={t.account || ""}
          onChange={(e) => patch({ account: e.target.value })}
        >
          <option value="">{move ? "转出账户" : "账户待分配"}</option>
          {accounts}
        </select>
        {move ? (
          <select
            aria-label="目标账户"
            value={t.to || ""}
            onChange={(e) => patch({ to: e.target.value })}
          >
            <option value="">目标账户</option>
            {accounts}
          </select>
        ) : (
          <input
            placeholder="备注"
            value={t.note || ""}
            onChange={(e) => patch({ note: e.target.value })}
          />
        )}
      </div>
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
      {!t.id && !refund && (
        <select
          aria-label="记账方式"
          value={mode}
          onChange={(e) => select(e.target.value)}
        >
          <option value="book">记一笔</option>
          <option value="template">保存为快捷模板</option>
          <option value="remind">每月 · 打开应用时提醒</option>
          <option value="auto">每月 · 到期打开应用自动入账</option>
        </select>
      )}
      <div className="keypad">
        {"123456789.0<".split("").map((k) => (
          <button
            key={k}
            onClick={() => {
              let v = k === "<" ? value.slice(0, -1) : value + k;
              if (/^\d{0,11}(\.\d{0,2})?$/.test(v))
                change(v.startsWith(".") ? "0" + v : v);
            }}
          >
            {k === "<" ? <Delete size={20} /> : k}
          </button>
        ))}
      </div>
      <div className="line">
        {t.id && (
          <button
            aria-label="删除"
            className="danger"
            onClick={() =>
              run(async () => {
                if (rows.some((r) => r.original === t.id))
                  throw Error("请先删除关联退款");
                if (confirm("移除此记录？已生成的周期不会再次补记。")) {
                  await save([["transactions", t.id, "delete"]]);
                  close();
                }
              })
            }
          >
            <Trash2 />
          </button>
        )}
        <button className="primary grow" onClick={submit}>
          {t.pending
            ? "确认为独立交易"
            : mode === "book"
              ? "保存账单"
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
        <button
          onClick={() =>
            edit({
              type: "refund",
              merchant: t.merchant,
              original: t.id,
              account: t.account,
              amount: (amount(t) - returned) / 100,
            })
          }
        >
          登记退款
        </button>
      )}
    </div>
  );
}
