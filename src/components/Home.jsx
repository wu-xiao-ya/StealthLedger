import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  Settings,
} from "lucide-react";
import { amount, booked, localDay, sum, totals, uid } from "../services/ledger";
import { CategoryGlyph } from "./CategoryGlyph";
import { Rows } from "./Entries";
import "./home.css";

function offsetDay(date, offset) {
  const day = new Date(date + "T12:00");
  day.setDate(day.getDate() + offset);
  return localDay(day);
}

function relativeDay(offset) {
  if (!offset) return "今天";
  if (offset === 1) return "明天";
  if (offset === -1) return "昨天";
  return Math.abs(offset) + (offset > 0 ? " 天后" : " 天前");
}

// Both axes use pointer capture so a drag can finish outside its handle.
function useDrag(axis, finish) {
  const gesture = useRef(null);
  const dragged = useRef(false);
  const [delta, move] = useState(0);
  return {
    delta,
    handlers: {
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0) return;
        dragged.current = false;
        gesture.current = { id: event.pointerId, start: event[axis] };
        event.target.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        if (event.pointerId !== gesture.current?.id) return;
        const distance = event[axis] - gesture.current.start;
        if (Math.abs(distance) > 5) dragged.current = true;
        if (dragged.current) move(distance);
      },
      onPointerUp(event) {
        if (event.pointerId !== gesture.current?.id) return;
        const distance = event[axis] - gesture.current.start;
        gesture.current = null;
        move(0);
        if (dragged.current) finish(distance);
      },
      onLostPointerCapture() {
        gesture.current = null;
        move(0);
      },
      onPointerCancel() {
        gesture.current = null;
        move(0);
      },
      onClickCapture(event) {
        if (event.detail && dragged.current) event.stopPropagation();
      },
    },
  };
}

const colors = ["#edb694", "#eab2a0", "#e7c992", "#d8b5a6", "#e8c0ae"];
const ticks = Array.from({ length: 23 }, (_, i) => i - 11);

function DayStack({ ctx }) {
  const { rows, data, today, open, edit, hidden, fmt, category } = ctx;
  const [offset, select] = useState(0);
  const date = offsetDay(today, offset);
  const byDay = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      if (!booked(row)) continue;
      if (!map.has(row.date)) map.set(row.date, []);
      map.get(row.date).push(row);
    }
    return map;
  }, [rows]);
  const plans = data.plans.filter((p) => !p.paused);
  const deck = useDrag("clientX", (dx) => {
    if (Math.abs(dx) > 32) select(offset - Math.sign(dx));
  });
  const ruler = useDrag("clientX", (dx) =>
    select(offset - Math.round(dx / 48)),
  );
  const position = Math.max(-1, Math.min(1, deck.delta / 150));
  const preview = offset - Math.round(ruler.delta / 48);
  const tone =
    colors[((preview % colors.length) + colors.length) % colors.length];
  return (
    <section className="home-stage" data-moving={!!(deck.delta || ruler.delta)}>
      <div className="home-blush" style={{ backgroundColor: tone }} />
      <div className="home-head flex items-center">
        <button
          className="home-day grow"
          data-date={date}
          onClick={() => select(0)}
        >
          <strong>{relativeDay(offset)}</strong>
          <small>
            {date.replaceAll("-", ".")} 周
            {"日一二三四五六"[new Date(date + "T12:00").getDay()]}
          </small>
        </button>
        <button
          title={hidden ? "显示金额" : "隐藏金额"}
          onClick={ctx.toggleHidden}
        >
          {hidden ? <EyeOff size={21} /> : <Eye size={21} />}
        </button>
        <button title="设置" onClick={() => open("设置")}>
          <Settings size={21} />
        </button>
      </div>
      <div className="home-deck" {...deck.handlers}>
        {[-2, -1, 0, 1, 2].map((index) => {
          const day = offsetDay(today, preview + index);
          const entries = byDay.get(day) || [];
          const scheduled = plans
            .filter((p) => p.next === day)
            .map((p) => p.entry);
          const list = entries.length ? entries : scheduled;
          const empty = !list.length;
          const future = day > today;
          const { expense, income } = totals(list);
          const value = fmt(expense || income);
          const categories = [...new Set(list.map((row) => row.category))];
          const slot = index + position;
          const depth = Math.abs(slot);
          function activate() {
            if (index) return select(preview + index);
            if (entries.length) return open("当日账单", day);
            if (scheduled.length) return open("周期账单");
            edit(future ? { date: day, mode: "remind" } : { date: day });
          }
          return (
            <button
              key={day}
              className="home-ticket"
              data-current={index === 0}
              data-empty={empty}
              data-date={day}
              aria-hidden={!!index}
              tabIndex={index ? -1 : 0}
              style={{
                zIndex: Math.round(100 - depth * 30),
                transform: `translate(${slot * 24}%, ${depth * 4}%) rotate(${slot * 10}deg) scale(${1 - depth * 0.085})`,
              }}
              onClick={activate}
            >
              <span className="home-paper">
                {empty ? (
                  <>
                    <Plus size={33} strokeWidth={1.5} />
                    <b>{future ? "添加计划" : "记一笔"}</b>
                  </>
                ) : (
                  <>
                    <span
                      key={list[0]?.id + ":" + list.length}
                      className="home-icons"
                    >
                      {categories.slice(0, 4).map((id) => (
                        <span key={id || "none"}>
                          <CategoryGlyph category={category(id)} size={21} />
                        </span>
                      ))}
                    </span>
                    <b className="home-merchant truncate">
                      {list[0]?.merchant ||
                        category(list[0]?.category)?.name ||
                        "账单"}
                    </b>
                    <small>
                      {entries.length ? "" : "计划"}
                      {expense ? "净支出" : income ? "收入" : "净支出"} ·{" "}
                      {list.length} 笔
                    </small>
                    <strong
                      style={{
                        fontSize: Math.min(34, 262 / (value.length + 1)),
                      }}
                    >
                      ¥ {value}
                    </strong>
                  </>
                )}
                <span className="home-stub">{day.replaceAll("-", " / ")}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="home-ruler" {...ruler.handlers}>
        {ticks.map((i) => {
          const day = offsetDay(today, preview + i);
          const planned = plans.some((p) => p.next === day);
          return (
            <button
              key={day}
              data-date={day}
              data-mark={byDay.has(day) ? "booked" : planned ? "plan" : ""}
              aria-label={day}
              aria-current={i === 0 ? "date" : undefined}
              style={{
                transform: `translateX(${i * 48 + ruler.delta + (preview - offset) * 48 + position * 48}px)`,
              }}
              onClick={() => select(offset + i)}
            >
              {day === today ? "今" : Number(day.slice(-2))}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Template({ ctx, entry }) {
  const timer = useRef();
  const held = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      onPointerDown={() => {
        held.current = false;
        timer.current = setTimeout(() => {
          held.current = true;
          if (ctx.hidden) return ctx.fail("请先显示金额再编辑账单");
          ctx.edit({ ...entry, date: ctx.today });
        }, 520);
      }}
      onPointerCancel={() => clearTimeout(timer.current)}
      onPointerLeave={() => clearTimeout(timer.current)}
      onPointerUp={() => clearTimeout(timer.current)}
      onClick={() => {
        if (held.current) return;
        const tx = {
          ...entry,
          id: uid(),
          date: ctx.today,
          time: new Date().toTimeString().slice(0, 5),
        };
        ctx.run(
          () => ctx.save([["transactions", tx, "add"]]),
          "已入账",
          () => ctx.save([["transactions", tx.id, "delete"]]),
        );
      }}
    >
      {entry.merchant} {ctx.fmt(amount(entry))}
    </button>
  );
}

function MonthSummary({ ctx }) {
  const { items, month, today, data, fmt, open, hidden, rows, days } = ctx;
  const [net, flip] = useState(false);
  const total = totals(items);
  const limit = sum(data.budgets.filter((b) => b.period === "monthly"));
  const left = limit - total.expense;
  const remaining = days - (today.startsWith(month) ? +today.slice(-2) - 1 : 0);
  const pending = rows.filter((t) => t.pending);
  const due = data.plans.filter((p) => !p.paused && p.next <= today);
  const currentMonth = today.slice(0, 7);
  return (
    <>
      <div className="home-month flex items-center justify-center">
        <button title="上月" onClick={() => ctx.shift(-1)}>
          <ChevronLeft size={17} />
        </button>
        <button onClick={() => ctx.setMonth(currentMonth)}>
          {month.slice(0, 4)} 年 {+month.slice(5)} 月
        </button>
        <button title="下月" onClick={() => ctx.shift(1)}>
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="home-totals">
        <button onClick={() => flip(!net)}>
          <small>{net ? "净流量" : "净支出"}</small>
          <strong>¥ {fmt(net ? total.net : total.expense)}</strong>
        </button>
        <button onClick={() => open("预算")}>
          <small>收入</small>
          <strong className="positive">¥ {fmt(total.income)}</strong>
        </button>
      </div>
      <button className="home-budget" onClick={() => open("预算")}>
        <span>
          {limit
            ? (left < 0 ? "预算超出" : "预算剩余") + " " + fmt(Math.abs(left))
            : "设置月预算"}
        </span>
        {!!limit && (
          <small>
            {left >= 0 && month >= currentMonth
              ? "日均可用 " + fmt(Math.floor(left / remaining))
              : "月预算 " + fmt(limit)}
          </small>
        )}
        <ChevronRight size={15} />
        {!!limit && (
          <progress
            max={hidden ? 1 : limit}
            value={hidden ? 0 : Math.max(0, total.expense)}
          />
        )}
      </button>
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
      <div className="chips">
        <button onClick={() => open("周期账单")}>
          <CalendarDays size={16} /> 周期账单 {due.length || ""}
        </button>
        {data.templates.map(({ id, entry }) => (
          <Template key={id} ctx={ctx} entry={entry} />
        ))}
        <button onClick={() => ctx.edit({ mode: "template" })}>
          <Plus size={16} />
          模板
        </button>
      </div>
      <div className="line">
        <h2>最近流水</h2>
        <button onClick={() => open("全部流水")}>
          全部流水 <ChevronRight size={16} />
        </button>
      </div>
      {items.length ? (
        <Rows key={month} ctx={ctx} items={items} />
      ) : (
        <div className="text-center">
          <small>本月暂无流水</small>
          <button onClick={() => open("导入与备份")}>导入账单</button>
          <button className="primary ml-4" onClick={() => ctx.edit()}>
            记第一笔
          </button>
        </div>
      )}
    </>
  );
}

const stops = ["full", "half", "low"];

export function Overview({ ctx }) {
  const [snap, setSnap] = useState(1);
  const scroll = useRef(null);
  function settle(next) {
    if (next > snap) scroll.current.scrollTop = 0;
    setSnap(next);
  }
  const handle = useDrag("clientY", (dy) => {
    if (Math.abs(dy) < 22) return;
    const steps = Math.abs(dy) > window.innerHeight * 0.44 ? 2 : 1;
    settle(Math.min(2, Math.max(0, snap + Math.sign(dy) * steps)));
  });
  return (
    <div className="home-root" data-snap={stops[snap]}>
      <DayStack ctx={ctx} />
      <section
        className="home-panel"
        data-snap={stops[snap]}
        data-moving={!!handle.delta}
        style={{ "--pull": handle.delta + "px" }}
      >
        <button
          className="home-handle"
          aria-expanded={snap === 0}
          aria-label="切换统计面板高度"
          {...handle.handlers}
          onClick={() => settle((snap + 2) % 3)}
        />
        <div className="home-scroll" ref={scroll}>
          <MonthSummary ctx={ctx} />
        </div>
      </section>
    </div>
  );
}
