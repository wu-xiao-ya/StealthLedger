import { Lens } from "./Lens";
import { useState, useRef, useEffect } from "react";
import {
  Eye,
  EyeOff,
  Plus,
  ChevronRight,
  WalletCards,
  CalendarDays,
  Trash2,
  Pause,
  Play,
  ReceiptText,
  Settings2,
} from "lucide-react";
import { Ticket, Rows } from "./Entries";
import {
  amount,
  balance,
  localDay,
  pad,
  totals,
  sum,
  cents,
  uid,
  nextDate,
  due,
} from "../services/ledger.js";

function groupBy(items, key) {
  const map = new Map();
  for (const t of items) {
    const k = key(t);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(t);
  }
  return map;
}
export function Plans({ ctx }) {
  const { data, save, run, rows, fmt, edit } = ctx;
  return (
    <div className="stack">
      <button className="primary" onClick={() => edit({ mode: "remind" })}>
        新增月度计划
      </button>
      {data.plans.map((p) => (
        <div key={p.id} className="rule">
          <strong>
            {p.entry.merchant} · {fmt(amount(p.entry))}
          </strong>
          <small>
            {p.paused ? "暂停" : p.auto ? "自动" : "提醒"} · {p.next}
          </small>
          <div className="line">
            <button
              disabled={p.paused || p.next > localDay()}
              onClick={() => run(() => save(due(p, rows)), "已处理")}
            >
              确认入账
            </button>
            <button
              onClick={() =>
                run(() =>
                  save([["plans", { ...p, next: nextDate(p.next, p.anchor) }]]),
                )
              }
            >
              跳过本期
            </button>
            <button
              title={p.paused ? "恢复" : "暂停"}
              onClick={() =>
                run(() => save([["plans", { ...p, paused: !p.paused }]]))
              }
            >
              {p.paused ? <Play /> : <Pause />}
            </button>
            <button
              title="删除计划"
              onClick={() =>
                confirm("删除计划并保留历史记录？") &&
                run(() => save([["plans", p.id, "delete"]]))
              }
            >
              <Trash2 />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function Overview({ ctx }) {
  const { month, items, data, fmt, open, edit, run, save, rows, days, today } =
    ctx;
  const m = totals(items),
    pending = rows.filter((t) => t.pending);
  const limit = sum(data.budgets.filter((b) => b.period === "monthly"));
  const left = limit - m.expense;
  const remaining = days - (today.startsWith(month) ? +today.slice(-2) - 1 : 0);
  const plans = data.plans.filter((p) => !p.paused && p.next <= today);
  const [summary, flip] = useState(false);
  const [fan, setFan] = useState(false);
  const groups = [...groupBy(items, (t) => t.date)];
  const timer = useRef(),
    held = useRef(false);
  return (
    <>
      <section className="summary balance">
        <button onClick={() => flip(!summary)}>
          <small>{summary ? "本月净流量" : "本月净支出"}</small>
          <strong>¥ {fmt(summary ? m.net : m.expense)}</strong>
        </button>
        <button className="budgetLink" onClick={() => open("预算")}>
          <span>
            收入 <b>{fmt(m.income)}</b>
          </span>
          <span>
            {limit ? (left < 0 ? "预算超出" : "预算剩余") : "预算"}{" "}
            <b>{limit ? fmt(Math.abs(left)) : "未设置"}</b>
            <ChevronRight size={14} />
          </span>
        </button>
        {!!limit && (
          <div className="allowance">
            <progress
              max={ctx.hidden ? 1 : limit}
              value={ctx.hidden ? 0 : Math.max(0, m.expense)}
            />
            <small>
              {left >= 0 && month >= today.slice(0, 7)
                ? "日均可用 " + fmt(Math.floor(left / remaining))
                : "月预算 " + fmt(limit)}
            </small>
          </div>
        )}
      </section>
      {ctx.active === false && (
        <button className="notice" onClick={() => open("设置")}>
          自动识别已暂停 · 管理权限
        </button>
      )}
      {!!pending.length && (
        <button className="notice" onClick={() => open("待核对")}>
          待核对 {pending.length} 笔 · 疑似重复{" "}
          {pending.filter((t) => t.match || t.pending === "疑似重复").length} 笔
        </button>
      )}
      <Lens className="quick" id="quickLens">
        <div className="chips">
          <button onClick={() => open("周期账单")}>
            <CalendarDays size={16} />
            周期账单 {plans.length || ""}
          </button>
          {data.templates.map(({ entry, id }) => (
            <button
              key={id}
              onPointerDown={() => {
                held.current = false;
                timer.current = setTimeout(() => {
                  held.current = true;
                  edit({ ...entry, date: today });
                }, 520);
              }}
              onPointerCancel={() => clearTimeout(timer.current)}
              onPointerUp={() => clearTimeout(timer.current)}
              onClick={() => {
                if (held.current) return;
                const tx = {
                  ...entry,
                  id: uid(),
                  date: today,
                  time: new Date().toTimeString().slice(0, 5),
                };
                run(
                  () => save([["transactions", tx, "add"]]),
                  "已入账",
                  () => save([["transactions", tx.id, "delete"]]),
                );
              }}
            >
              {entry.merchant} {fmt(amount(entry))}
            </button>
          ))}
          <button onClick={() => edit({ mode: "template" })}>
            <Plus size={16} />
            模板
          </button>
        </div>
      </Lens>
      <div className="line ticketHeading">
        <h2 className="grow">每日小票</h2>
        {groups.length > 1 && (
          <button onClick={() => setFan(!fan)}>{fan ? "列表" : "票扇"}</button>
        )}
        <button onClick={() => open("全部流水")}>
          全部流水 <ChevronRight size={16} />
        </button>
      </div>
      {!groups.length && (
        <div className="empty">
          <ReceiptText size={38} />
          <h2>本月暂无流水</h2>
          <div className="line">
            <button onClick={() => open("导入与备份")}>导入账单</button>
            <button className="primary" onClick={() => edit()}>
              记第一笔
            </button>
          </div>
        </div>
      )}
      {fan && (
        <div className="fan">
          {groups.slice(0, 3).map(([date, list]) => (
            <button key={date} onClick={() => open("当日账单", date)}>
              {date.slice(5)}
              <b>{fmt(totals(list).expense)}</b>
            </button>
          ))}
        </div>
      )}
      {groups.map(([date, list], i) => (
        <Ticket key={date} ctx={ctx} date={date} items={list} expanded={!i} />
      ))}
    </>
  );
}

export function Calendar({ ctx }) {
  const { items, month, days, today, open, data, hidden } = ctx;
  const grouped = groupBy(items, (t) => t.date);
  const [waves, wave] = useState([]);
  const start = (new Date(month + "-01T12:00").getDay() + 6) % 7;
  return (
    <>
      <section className="calendar">
        {"一二三四五六日".split("").map((d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from({ length: start }, (_, i) => (
          <i key={i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = month + "-" + pad(i + 1),
            list = grouped.get(date) || [],
            total = totals(list);
          return (
            <button
              key={date}
              className={date === today ? "today" : ""}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect(),
                  p = e.currentTarget.parentNode.getBoundingClientRect();
                wave((old) => [
                  ...old.slice(-1),
                  {
                    id: uid(),
                    left: box.left + box.width / 2 - p.left,
                    top: box.top + box.height / 2 - p.top,
                  },
                ]);
                open("当日账单", date);
              }}
            >
              {i + 1}
              <small>
                {!list.length
                  ? ""
                  : hidden
                    ? "··"
                    : Math.abs(total.expense) >= 100000
                      ? (total.expense / 100000).toFixed(1) + "k"
                      : total.expense / 100}
              </small>
              {total.income > 0 && <i />}
              {data.plans.some((p) => !p.paused && p.next === date) && (
                <i className="planned" />
              )}
            </button>
          );
        })}
        {waves.map(({ id, ...style }) => (
          <span key={id} className="wave" style={style} />
        ))}
      </section>
      <div className="line">
        <small>每日净支出 · 绿点收入 · 橙点计划</small>
      </div>
      {data.plans
        .filter((p) => !p.paused && p.next.startsWith(month))
        .map((p) => (
          <button className="line" key={p.id} onClick={() => open("周期账单")}>
            {p.next} · {p.entry.merchant}
          </button>
        ))}
    </>
  );
}

export function AccountEditor({ ctx, account }) {
  const [name, set] = useState(account?.name || ""),
    [debt, setDebt] = useState(account?.debt || false),
    [value, input] = useState(String(Math.abs(account?.opening || 0) / 100));
  return (
    <div className="stack">
      <input
        placeholder="账户名称"
        maxLength={32}
        value={name}
        onChange={(e) => set(e.target.value)}
      />
      <div className="segments">
        <button
          disabled={!!account}
          aria-pressed={!debt}
          onClick={() => setDebt(false)}
        >
          资产
        </button>
        <button
          disabled={!!account}
          aria-pressed={debt}
          onClick={() => setDebt(true)}
        >
          负债
        </button>
      </div>
      <label>
        {debt ? "期初欠款" : "期初余额"}
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => input(e.target.value)}
        />
      </label>
      <button
        className="primary"
        onClick={() =>
          ctx.run(async () => {
            if (!name.trim() || cents(value) < 0)
              throw Error("检查账户名称与金额");
            await ctx.save([
              [
                "accounts",
                {
                  id: account?.id || uid(),
                  name: name.trim(),
                  opening: cents(value) * (debt ? -1 : 1),
                  debt,
                },
              ],
            ]);
            ctx.close();
          })
        }
      >
        保存账户
      </button>
    </div>
  );
}

function Card({ a, ctx }) {
  const [drag, set] = useState(0),
    [peek, reveal] = useState(false),
    [expanded, toggle] = useState(false);
  const start = useRef(),
    dragged = useRef(false);
  useEffect(() => {
    const hide = () => {
      reveal(false);
      set(0);
    };
    const timeout = setTimeout(hide, 10000);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [peek]);
  const list = ctx.rows.filter(
    (t) => !t.pending && (t.account === a.id || t.to === a.id),
  );
  const show = peek && !ctx.hidden;
  return (
    <article
      className={
        "bank " + (a.debt ? "debt" : "") + (expanded ? " expanded" : "")
      }
    >
      <div className="line">
        <button className="grow" onClick={() => toggle(!expanded)}>
          <WalletCards />
          {a.name}
        </button>
        <button title="编辑账户" onClick={() => ctx.open("编辑账户", a)}>
          <Settings2 />
        </button>
      </div>
      <small>{a.debt ? "负债账户 · 账户净值" : "可用余额"}</small>
      <button
        className="film"
        aria-label="临时显示余额"
        style={{ "--drag": drag + "px" }}
        onPointerDown={(e) => {
          dragged.current = false;
          start.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (start.current != null)
            set(Math.max(0, start.current - e.clientX));
        }}
        onPointerCancel={() => {
          start.current = null;
          set(0);
        }}
        onPointerUp={(e) => {
          dragged.current = drag > 5;
          if (drag > e.currentTarget.offsetWidth * 0.4 && !ctx.hidden)
            reveal(true);
          start.current = null;
          set(0);
        }}
        onClick={() => {
          if (!ctx.hidden && !dragged.current) reveal(!show);
          dragged.current = false;
        }}
      >
        {show ? "¥ " + ctx.fmt(balance(a, list)) : "••••  ••••"}
        {show ? <EyeOff /> : <Eye />}
      </button>
      {expanded && <Rows ctx={ctx} items={list} />}
    </article>
  );
}
export function Wallet({ ctx }) {
  const accounts = ctx.data.accounts;
  return (
    <>
      <div className="assets">
        <div>
          <small>净资产</small>
          <h1>¥ {ctx.fmt(sum(accounts, (a) => balance(a, ctx.rows)))}</h1>
        </div>
        <button title="添加账户" onClick={() => ctx.open("添加账户")}>
          <Plus />
        </button>
      </div>
      <Lens className="quick" id="walletLens">
        <div className="chips">
          {["转账", "还款", "周期账单"].map((s, i) => (
            <button
              key={s}
              onClick={() =>
                i === 2
                  ? ctx.open(s)
                  : ctx.edit({ type: i ? "repay" : "transfer" })
              }
            >
              {s}
            </button>
          ))}
        </div>
      </Lens>
      <div className="deck">
        {accounts.map((a) => (
          <Card key={a.id + String(ctx.hidden)} a={a} ctx={ctx} />
        ))}
      </div>
      {!accounts.length && (
        <button className="primary" onClick={() => ctx.open("添加账户")}>
          添加首个账户
        </button>
      )}
      <button onClick={() => ctx.open("全部流水", { account: "none" })}>
        未分配账户 · {ctx.rows.filter((t) => !t.account && !t.pending).length}{" "}
        笔
      </button>
    </>
  );
}

export function Report({ ctx }) {
  const [yearly, select] = useState(false);
  const { rows, month, fmt, category, open, today } = ctx;
  const prefix = yearly ? month.slice(0, 4) : month;
  const last = new Date(month + "-01T12:00");
  last.setMonth(last.getMonth() - (yearly ? 12 : 1));
  const prior = localDay(last).slice(0, prefix.length);
  const match = (p) =>
    rows.filter(
      (t) =>
        !t.pending &&
        t.date.startsWith(p) &&
        (!today.startsWith(prefix) ||
          t.date.slice(p.length) <= today.slice(p.length)),
    );
  const group = match(prefix),
    stats = totals(group),
    prev = totals(match(prior));
  const list = [
    ...groupBy(
      group.filter((t) => ["expense", "refund"].includes(t.type)),
      (t) => t.category,
    ),
  ]
    .map(([id, l]) => [id, totals(l).expense])
    .sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...list.map((i) => Math.abs(i[1])));
  return (
    <>
      <div className="segments">
        <button aria-pressed={!yearly} onClick={() => select(false)}>
          月报
        </button>
        <button aria-pressed={yearly} onClick={() => select(true)}>
          年报
        </button>
      </div>
      <section className="summary">
        <small>{prefix} · 净支出</small>
        <strong>¥ {fmt(stats.expense)}</strong>
        <p>
          较上{yearly ? "年" : "月"}同期 {fmt(stats.expense - prev.expense)}
        </p>
        <div className="line">
          收入 {fmt(stats.income)} · 净流量 {fmt(stats.net)}
        </div>
      </section>
      <h2>分类净支出</h2>
      {!list.length && <small>暂无支出</small>}
      {list.map(([id, n]) => (
        <button
          className="bar"
          key={id}
          onClick={() =>
            open("全部流水", {
              category: id,
              from: prefix + "-01" + (yearly ? "-01" : ""),
              until: prefix + (yearly ? "-12-31" : "-31"),
            })
          }
        >
          <span>{category(id)?.name || "其他"}</span>
          <b>{fmt(n)}</b>
          <progress
            style={{ "--tint": category(id)?.color }}
            value={ctx.hidden ? 0 : Math.abs(n)}
            max={ctx.hidden ? 1 : max}
          />
        </button>
      ))}
      <button onClick={() => open("预算")}>
        预算管理 <ChevronRight size={16} />
      </button>
    </>
  );
}
