import {
  useCallback,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  WalletCards,
} from "lucide-react";
import {
  amount,
  balance,
  localDay,
  sum,
  totals,
  uid,
} from "../services/ledger";
import { snapIndex, tracker, spring } from "../motion";
import { cardColor } from "./cardColor";
import DayStack from "./DayStack";
import { Rows } from "./Entries";
import "./home.css";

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

function Highlights({ ctx }) {
  const { rows, data, today, hidden, fmt } = ctx;
  const start = new Date(today + "T12:00");
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const date = localDay(d);
    return totals(rows.filter((r) => r.date === date)).expense;
  });
  const accounts = data.accounts.map((a, i) => ({
    ...a,
    tone: cardColor(a, i),
    value: balance(a, rows),
  }));
  const debt = sum(
    accounts.filter((a) => a.debt),
    (a) => Math.max(0, -a.value),
  );
  return (
    <>
      {!!accounts.length && (
        <div className="account-strip">
          {accounts.map((a) => (
            <button
              key={a.id}
              style={{ backgroundColor: a.tone }}
              onClick={ctx.showWallet}
            >
              {a.cover && <img src={a.cover} alt="" />}
              <b>{a.name}</b>
              <small>{a.debt ? "负债账户" : "账面余额"}</small>
              <strong>¥ {fmt(a.value)}</strong>
            </button>
          ))}
        </div>
      )}
      <div className="home-metrics">
        <button onClick={() => ctx.open("全部流水")}>
          <small>本周净支出</small>
          <b>¥ {fmt(sum(week, (x) => x))}</b>
          <span className="week-bars">
            {week.map((v, i) => (
              <span key={i}>
                <i
                  style={{
                    height: hidden
                      ? 3
                      : Math.max(
                          3,
                          Math.round((32 * v) / Math.max(...week, 1)),
                        ),
                  }}
                />
                {"一二三四五六日"[i]}
              </span>
            ))}
          </span>
        </button>
        <button onClick={ctx.showWallet}>
          <WalletCards size={24} />
          <small>{debt ? "待还款" : "账户净值"}</small>
          <b>¥ {fmt(debt || sum(accounts, (a) => a.value))}</b>
        </button>
      </div>
    </>
  );
}
function Quick({ ctx, due }) {
  const [editing, toggle] = useState(false);
  const order = ctx.options.quickOrder || [];
  const rank = (t) =>
    order.includes(t.id) ? order.indexOf(t.id) : order.length;
  const list = [...ctx.data.templates].sort((a, b) => rank(a) - rank(b));
  function shift(i) {
    const ids = list.map((t) => t.id);
    [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
    ctx.run(() => ctx.save([["settings", { key: "quickOrder", value: ids }]]));
  }
  return (
    <>
      <div className="line">
        <b className="grow">随手记</b>
        {list.length > 1 && (
          <button onClick={() => toggle(!editing)}>
            {editing ? "完成" : "排序"}
          </button>
        )}
        <button onClick={() => ctx.edit({ mode: "template" })}>
          <Plus size={16} />
          模板
        </button>
      </div>
      <div className="home-quick">
        {list.map(({ id, entry }, i) =>
          editing ? (
            <button key={id} disabled={!i} onClick={() => shift(i)}>
              <ChevronLeft size={16} />
              {entry.merchant}
            </button>
          ) : (
            <Template key={id} ctx={ctx} entry={entry} />
          ),
        )}
        <button onClick={() => ctx.open("周期账单")}>
          <CalendarDays size={17} />
          周期账单 {due.length || ""}
        </button>
      </div>
    </>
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
  const ratio =
    limit && !hidden
      ? Math.max(0, Math.round((100 * total.expense) / limit))
      : 0;
  return (
    <>
      <div className="home-totals">
        <div>
          <div className="home-month">
            <button title="上月" onClick={() => ctx.shift(-1)}>
              <ChevronLeft size={15} />
            </button>
            <button onClick={() => ctx.setMonth(currentMonth)}>
              {month.slice(0, 4)} 年 {+month.slice(5)} 月
            </button>
            <button title="下月" onClick={() => ctx.shift(1)}>
              <ChevronRight size={15} />
            </button>
          </div>
          <button className="net-amount" onClick={() => flip(!net)}>
            <small>{net ? "净流量" : "净支出"}</small>
            <strong>¥{fmt(net ? total.net : total.expense)}</strong>
          </button>
        </div>
        <button onClick={() => open("全部流水")}>
          <span>
            收入 <b className="positive">¥{fmt(total.income)}</b>
          </span>
          <small>{items.length} 笔</small>
        </button>
      </div>
      <button
        className="home-budget"
        onClick={() => open("预算")}
        style={{ "--used": Math.min(100, ratio) + "%" }}
      >
        {limit ? (
          <>
            <span>
              <small>已花 {hidden ? "" : ratio + "%"}</small>
              <b>¥{fmt(total.expense)}</b>
            </span>
            <span>
              <small>
                {left < 0 ? "预算超出" : "预算剩余"}{" "}
                {left >= 0 &&
                  month >= currentMonth &&
                  " · 日均 " + fmt(Math.floor(left / remaining))}
              </small>
              <b>¥{fmt(Math.abs(left))}</b>
            </span>
          </>
        ) : (
          <>
            设置月预算 <ChevronRight size={15} />
          </>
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
      <Quick ctx={ctx} due={due} />
      <Highlights ctx={ctx} />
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
  const panel = useRef(null),
    scroll = useRef(null),
    state = useRef({ index: 2 }),
    [snap, setSnap] = useState(2);
  const s = () => state.current;
  const paint = useCallback((value) => {
    const {
      points: [top, , low],
    } = state.current;
    const el = scroll.current;
    const y = Math.max(top, Math.min(low, value));
    const max = el.scrollHeight - el.clientHeight;
    const overflow = value > low ? value - low : Math.min(0, value - top + max);
    const rubber = 24 * Math.tanh(overflow / 90);
    panel.current.style.transform =
      "translate3d(0," + (y - top + rubber) + "px,0)";
    el.style.setProperty("--position", y + "px");
    el.scrollTop = Math.min(max, Math.max(0, top - value));
    state.current.value = value;
  }, []);
  function settle(index, v = 0, target = s().points[index]) {
    const a = s();
    a.cancel?.();
    a.index = index;
    setSnap(index);
    const start = a.value;
    a.cancel = spring({
      from: start,
      to: target,
      velocity: v,
      update: paint,
      done: () => {
        a.cancel = null;
      },
    });
  }
  useLayoutEffect(() => {
    const element = panel.current;
    const a = state.current;
    function measure() {
      a.cancel?.();
      a.drag = null;
      const top = element.offsetTop,
        low = element.previousElementSibling.offsetHeight;
      a.points = [top, top + (low - top) * 0.49, low];
      paint(a.points[a.index] - (a.index === 0 ? scroll.current.scrollTop : 0));
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element.parentElement);
    observer.observe(element.previousElementSibling);
    return () => {
      observer.disconnect();
      clearTimeout(a.wheel);
      a.cancel?.();
    };
  }, [paint]);
  function start(e) {
    if (!e.isPrimary || e.button !== 0) return;
    const a = s();
    a.block = false;
    a.cancel?.();
    e.target.closest("button")?.setPointerCapture(e.pointerId);
    const speed = tracker();
    speed.push(e.clientY);
    const strip = e.target.closest(".home-quick,.account-strip");
    clearTimeout(a.wheel);
    a.drag = {
      strip,
      left: strip?.scrollLeft,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: a.value,
      speed,
      handle: !!e.target.closest(".home-handle"),
    };
  }
  function move(e) {
    const a = s(),
      d = a.drag;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.y;
    if (!d.locked) {
      if (Math.hypot(dy, e.clientX - d.x) < 6) return;
      if (Math.abs(e.clientX - d.x) > Math.abs(dy)) {
        if (!d.strip) {
          a.drag = null;
          if (a.value >= a.points[0]) settle(snapIndex(a.points, a.value, 0));
          return;
        }
        d.horizontal = true;
      }
      a.cancel?.();
      d.start = a.value;
      a.block = d.locked = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      if (d.handle) d.start = Math.max(a.points[0], d.start);
    }
    if (d.horizontal) {
      d.strip.scrollLeft = d.left + d.x - e.clientX;
      return;
    }
    d.speed.push(e.clientY);
    paint(d.handle ? Math.max(a.points[0] - 20, d.start + dy) : d.start + dy);
  }
  function finish(e) {
    const a = s(),
      d = a.drag;
    if (!d || d.id !== e.pointerId) return;
    a.drag = null;
    if (!d.locked || d.horizontal) {
      if (a.value >= a.points[0] && !a.points.includes(a.value))
        settle(snapIndex(a.points, a.value, 0));
      return;
    }
    d.speed.push(e.clientY);
    const v =
      e.type === "pointercancel"
        ? 0
        : Math.min(3, Math.max(-3, d.speed.velocity()));
    const top = a.points[0],
      view = scroll.current;
    if (!d.handle && a.value < top) {
      const target = Math.min(
        top,
        Math.max(
          top - view.scrollHeight + view.clientHeight,
          a.value + v * 175,
        ),
      );
      settle(0, v, target);
    } else settle(snapIndex(a.points, a.value, v), v);
  }
  return (
    <div className="home-root" data-snap={stops[snap]}>
      <DayStack ctx={ctx} />
      <section
        ref={panel}
        className="home-panel"
        data-snap={stops[snap]}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClickCapture={(e) => {
          if (e.detail && s().block) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
          const a = s();
          a.cancel?.();
          paint(
            Math.max(
              a.points[0] -
                scroll.current.scrollHeight +
                scroll.current.clientHeight,
              Math.min(a.points[2], a.value - e.deltaY),
            ),
          );
          clearTimeout(a.wheel);
          a.wheel = setTimeout(() => {
            if (panel.current)
              settle(
                snapIndex(a.points, a.value, 0),
                0,
                a.value < a.points[0] ? a.value : undefined,
              );
          }, 120);
        }}
      >
        <button
          className="home-handle"
          aria-expanded={snap === 0}
          aria-label="切换统计面板高度"
          onClick={() => settle((snap + 2) % 3)}
        />
        <div
          ref={scroll}
          className="home-scroll"
          onFocusCapture={(e) => {
            if (e.target.matches(":focus-visible") && snap !== 0) settle(0);
          }}
        >
          <MonthSummary ctx={ctx} />
        </div>
      </section>
    </div>
  );
}
