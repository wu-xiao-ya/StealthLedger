import { lazy, Suspense } from "react";
import { ChartPie, ChartBar } from "lucide-react";
import { CategoryGlyph } from "./CategoryGlyph";
import { useState } from "react";
import { ChevronRight, Trash2, Pause, Play, CalendarDays } from "lucide-react";
import {
  amount,
  localDay,
  pad,
  totals,
  uid,
  nextDate,
  planLabel,
  planOn,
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
        新增周期计划
      </button>
      {data.plans.map((p) => (
        <div key={p.id} className="rule">
          <strong>
            {p.entry.merchant} · {fmt(amount(p.entry))}
          </strong>
          <small>
            {planLabel(p.next, p.period)} ·{" "}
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
                  save([
                    [
                      "plans",
                      { ...p, next: nextDate(p.next, p.anchor, p.period) },
                    ],
                  ]),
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

export function Calendar({ ctx }) {
  const { items, month, days, today, open, data, hidden } = ctx;
  const schedule = Array.from(
    { length: days },
    (_, i) => month + "-" + pad(i + 1),
  ).flatMap((date) =>
    data.plans.filter((p) => planOn(p, date)).map((p) => ({ ...p, date })),
  );
  const grouped = groupBy(items, (t) => t.date);
  const [waves, wave] = useState([]);
  const [annual, setAnnual] = useState(false);
  const year = month.slice(0, 4);
  const monthGroups = groupBy(
    ctx.rows.filter((t) => !t.pending && t.date.startsWith(year)),
    (t) => t.date.slice(0, 7),
  );
  if (annual)
    return (
      <div className="unfold">
        <div className="line">
          <h1>{year}年</h1>
          <button className="positive" onClick={() => setAnnual(false)}>
            月视图
          </button>
        </div>
        <small>全年净支出</small>
        <h1>¥ {ctx.fmt(totals([...monthGroups.values()].flat()).expense)}</h1>
        <div className="year-grid">
          {Array.from({ length: 12 }, (_, i) => {
            const key = year + "-" + pad(i + 1),
              tx = monthGroups.get(key) || [],
              marked = new Set(tx.map((t) => Number(t.date.slice(-2))));
            const first = new Date(+year, i, 1),
              length = new Date(+year, i + 1, 0).getDate();
            return (
              <button
                key={key}
                aria-pressed={key === month}
                onClick={() => {
                  ctx.setMonth(key);
                  setAnnual(false);
                }}
              >
                <strong>{i + 1}月</strong>
                <span>
                  {Array.from({ length }, (_, d) => (
                    <i
                      key={d}
                      style={{
                        gridColumnStart:
                          d === 0 ? ((first.getDay() + 6) % 7) + 1 : undefined,
                      }}
                      className={marked.has(d + 1) ? "booked" : ""}
                    />
                  ))}
                </span>
                <small>{tx.length ? ctx.fmt(totals(tx).expense) : "—"}</small>
              </button>
            );
          })}
        </div>
      </div>
    );
  const start = (new Date(month + "-01T12:00").getDay() + 6) % 7;
  return (
    <>
      <div className="line calendar-heading">
        <div>
          <small>本月净支出</small>
          <h1>¥ {ctx.fmt(totals(items).expense)}</h1>
        </div>
        <button onClick={() => setAnnual(true)}>
          <CalendarDays size={17} />
          年视图
        </button>
      </div>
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
            total = totals(list),
            plan = schedule.find((p) => p.date === date),
            leading =
              list.reduce(
                (best, t) => (!best || amount(t) > amount(best) ? t : best),
                null,
              ) || plan?.entry,
            cat = ctx.category(leading?.category);
          return (
            <button
              key={date}
              aria-label={date}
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
              <span className="date-face">
                {cat && !hidden ? (
                  <span style={{ color: cat.color }}>
                    <CategoryGlyph category={cat} size={20} />
                  </span>
                ) : (
                  i + 1
                )}
              </span>
              {cat && !hidden && <span className="day-number">{i + 1}</span>}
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
              {plan && <i className="planned" />}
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
      {schedule.map((p) => (
        <button
          className="line"
          key={p.id + p.date}
          onClick={() => open("周期账单")}
        >
          {p.date} · {p.entry.merchant} · {planLabel(p.date, p.period)}
        </button>
      ))}
    </>
  );
}

const ExpensePie = lazy(() => import("./ExpensePie"));

export function Report({ ctx }) {
  const [pie, setPie] = useState(true);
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
  const slices = list
    .filter(([, n]) => n > 0)
    .map(([id, value]) => {
      const cat = category(id);
      return {
        id,
        value,
        category: cat,
        name: cat?.name || "其他",
        color: cat?.color || "#808895",
      };
    });
  const total = slices.reduce((sum, d) => sum + d.value, 0);
  const openCategory = (id) =>
    open("全部流水", {
      category: id,
      from: prefix + "-01" + (yearly ? "-01" : ""),
      until: today.startsWith(prefix)
        ? today
        : yearly
          ? prefix + "-12-31"
          : prefix + "-" + String(ctx.days).padStart(2, "0"),
    });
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
      <section className="summary report-summary">
        <small>{prefix} · 净支出</small>
        <strong>¥ {fmt(stats.expense)}</strong>
        <p>
          较上{yearly ? "年" : "月"}同期 {fmt(stats.expense - prev.expense)}
        </p>
        <div className="line">
          收入 {fmt(stats.income)} · 净流量 {fmt(stats.net)}
        </div>
      </section>
      <div className="line">
        <h2 className="grow">分类净支出</h2>
        <div className="segments">
          <button
            title="扇形图"
            aria-pressed={pie}
            onClick={() => setPie(true)}
          >
            <ChartPie size={19} />
          </button>
          <button
            title="条形图"
            aria-pressed={!pie}
            onClick={() => setPie(false)}
          >
            <ChartBar size={19} />
          </button>
        </div>
      </div>
      {pie && !ctx.hidden && list.length > 0 && (
        <Suspense fallback={<small>加载中…</small>}>
          <ExpensePie
            key={prefix}
            data={slices}
            fmt={fmt}
            openCategory={openCategory}
          />
          {total > 0 && list.some(([, n]) => n < 0) && (
            <small>占比仅统计净支出为正的分类</small>
          )}
        </Suspense>
      )}
      {!list.length && <small>暂无支出</small>}
      {list.map(([id, n]) => (
        <button
          className={pie ? "bar pie-row" : "bar"}
          key={id}
          onClick={() => openCategory(id)}
        >
          <span className="flex items-center gap-2">
            <i
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: category(id)?.color || "#808895" }}
            />
            <CategoryGlyph category={category(id)} size={24} />
            {category(id)?.name || "其他"}
            {pie && !ctx.hidden && n > 0 && (
              <small>{((n / total) * 100).toFixed(1)}%</small>
            )}
          </span>
          <b>{fmt(n)}</b>
          {!pie && (
            <progress
              style={{ "--tint": category(id)?.color }}
              value={ctx.hidden ? 0 : Math.abs(n)}
              max={ctx.hidden ? 1 : max}
            />
          )}
        </button>
      ))}
      <button onClick={() => open("预算")}>
        预算管理 <ChevronRight size={16} />
      </button>
    </>
  );
}
