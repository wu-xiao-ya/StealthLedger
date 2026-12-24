import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Plus, Settings } from "lucide-react";
import { booked, localDay, totals } from "../services/ledger";
import { reduced, spring, tick, tracker } from "../motion";
import { CategoryGlyph } from "./CategoryGlyph";
import "./day-stack.css";

const spacing = 48;
const hues = [
  "#ce7742",
  "#5286c8",
  "#b26a9f",
  "#378da3",
  "#b85e48",
  "#637fb2",
  "#bd873d",
];
const ticks = Array.from({ length: 17 }, (_, i) => i - 8);

function relativeDay(offset) {
  if (!offset) return "今天";
  if (offset === 1) return "明天";
  if (offset === -1) return "昨天";
  return Math.abs(offset) + (offset > 0 ? " 天后" : " 天前");
}

function usePosition() {
  const [position, setPosition] = useState(0);
  const [moving, setMoving] = useState(false);
  const current = useRef(0);
  const gesture = useRef(null);
  const dragged = useRef(false);
  const cancel = useRef(null);
  useEffect(() => () => cancel.current?.(), []);

  function update(next) {
    if (Math.round(next) !== Math.round(current.current)) tick();
    current.current = next;
    setPosition(next);
  }

  function select(to, velocity = 0) {
    cancel.current?.();
    const from = current.current;
    if (reduced() || from === to) {
      update(to);
      setMoving(false);
      return;
    }
    setMoving(true);
    cancel.current = spring({
      from,
      to,
      velocity,
      update,
      done: () => {
        update(to);
        setMoving(false);
      },
    });
  }

  function finish(event) {
    const drag = gesture.current;
    if (drag?.id !== event.pointerId) return;
    gesture.current = null;
    const released = event.type === "pointerup" && dragged.current;
    drag.samples.push(current.current);
    const limit = drag.ruler ? 12 : 2;
    const speed = released ? drag.samples.velocity() : 0;
    const velocity = Math.max(-limit / 135, Math.min(limit / 135, speed));
    select(Math.round(current.current + velocity * 135), velocity);
  }

  function handlers(ruler) {
    return {
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0 || gesture.current) return;
        cancel.current?.();
        dragged.current = false;
        const samples = tracker();
        samples.push(current.current);
        gesture.current = {
          id: event.pointerId,
          start: event.clientX,
          origin: current.current,
          stride: ruler
            ? spacing
            : Math.min(190, event.currentTarget.clientWidth * 0.4),
          ruler,
          samples,
        };
        event.target.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const drag = gesture.current;
        if (drag?.id !== event.pointerId) return;
        const dx = event.clientX - drag.start;
        if (!dragged.current) {
          if (Math.abs(dx) < 5) return;
          // The original ticket can leave the rendered window during a long swipe.
          event.currentTarget.setPointerCapture(event.pointerId);
          dragged.current = true;
          setMoving(true);
        }
        const next = drag.origin - dx / drag.stride;
        drag.samples.push(next);
        update(next);
      },
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture(event) {
        if (event.target === event.currentTarget || !dragged.current)
          finish(event);
      },
      onClickCapture(event) {
        if (event.detail && dragged.current) event.stopPropagation();
      },
    };
  }
  return { position, moving, select, handlers };
}

// Downsample the already decoded icon. Transparent margins and white logo
// backgrounds should have little influence on the tint.
function imageColor(image) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 12;
  const brush = canvas.getContext("2d");
  if (!brush) return;
  brush.drawImage(image, 0, 0, 12, 12);
  const pixels = brush.getImageData(0, 0, 12, 12).data;
  const rgb = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, alpha] = pixels.subarray(i, i + 4);
    const weight = alpha * (Math.max(r, g, b) - Math.min(r, g, b) + 2);
    total += weight;
    for (let c = 0; c < 3; c++) rgb[c] += weight * pixels[i + c];
  }
  if (total)
    return "rgb(" + rgb.map((n) => Math.round(n / total)).join(" ") + ")";
}

function fan(slot) {
  const depth = Math.abs(slot);
  const side = Math.sign(slot);
  const spread = Math.sqrt(depth);
  const flip = depth < 1 ? Math.sin(depth * Math.PI) ** 2 : 0;
  const x = side * (spread * 16 + flip * 44);
  const y = spread * 8 - flip * 4;
  const angle = side * (spread * 7 + flip * 8);
  return {
    zIndex: Math.round(90 - depth * 15),
    opacity: Math.max(0, Math.min(1, 5 - depth)),
    pointerEvents: depth >= 5 ? "none" : undefined,
    "--paper-weight": Math.min(1, depth) * 24 + 5 + "%",
    transform: `translate3d(${x}%, ${y}%, 0) rotate(${angle}deg) scale(${1 - spread * 0.073})`,
  };
}

const Paper = memo(function Paper({ item, readColor }) {
  const { list, categories, planned, value, label, future, shortDate } = item;
  const [major, minor] = value.split(".");
  return (
    <span className="home-paper">
      {list.length ? (
        <>
          <span className="home-icons" key={list[0].id + ":" + list.length}>
            {categories.map((cat, i) => (
              <span
                key={cat?.id || i}
                style={{
                  "--i": i,
                  backgroundColor: cat?.image ? "white" : cat?.color,
                }}
                onLoadCapture={(event) => readColor(cat.image, event.target)}
              >
                <CategoryGlyph category={cat} size={cat?.image ? 50 : 29} />
              </span>
            ))}
          </span>
          <b className="home-merchant truncate">
            {list[0].merchant || categories[0]?.name || "账单"}
            {list.length > 1 && " 等 " + list.length + " 笔"}
          </b>
          <small>
            {shortDate}
            {planned && " · 待扣"}
          </small>
          <span className="home-stub">
            <strong
              style={{
                fontSize: `min(33px, ${Math.min(21, 137 / (major.length + 2.6))}cqw)`,
              }}
            >
              <span>¥</span>
              {major}
              {minor && <span>.{minor}</span>}
            </strong>
            <small>
              {planned && "计划"}
              {label} · {list.length} 笔
            </small>
          </span>
        </>
      ) : (
        <>
          <Plus size={36} />
          <b>{future ? "添加计划" : "记一笔"}</b>
          <span className="home-stub">
            <small>{shortDate}</small>
          </span>
        </>
      )}
    </span>
  );
});

export default function DayStack({ ctx }) {
  const { rows, data, today, open, edit, hidden } = ctx;
  const { position, moving, select, handlers } = usePosition();
  const center = Math.round(position);
  const [colors, setColors] = useState(() => new Map());
  const readColor = useMemo(
    () => (src, image) => {
      if (!src || colors.has(src)) return;
      const tone = imageColor(image);
      if (tone) setColors((previous) => new Map(previous).set(src, tone));
    },
    [colors],
  );

  const { byDay, scheduled } = useMemo(() => {
    const byDay = new Map();
    const scheduled = new Map();
    for (const row of rows) {
      if (!booked(row)) continue;
      if (!byDay.has(row.date)) byDay.set(row.date, []);
      byDay.get(row.date).push(row);
    }
    for (const plan of data.plans) {
      if (plan.paused) continue;
      if (!scheduled.has(plan.next)) scheduled.set(plan.next, []);
      scheduled.get(plan.next).push(plan.entry);
    }
    return { byDay, scheduled };
  }, [rows, data.plans]);

  const days = useMemo(
    () =>
      ticks.map((i) => {
        const offset = center + i;
        const date = new Date(today + "T12:00");
        date.setDate(date.getDate() + offset);
        const day = localDay(date);
        const entries = byDay.get(day);
        const planned = !entries && scheduled.has(day);
        const list = entries || scheduled.get(day) || [];
        const categories = [...new Set(list.map((row) => row.category))]
          .slice(0, 4)
          .map((id) => ctx.category(id));
        const first = categories[0];
        const tone =
          colors.get(first?.image) ||
          first?.color ||
          hues[((offset % hues.length) + hues.length) % hues.length];
        const { expense, income } = totals(list);
        const weekday = "周" + "日一二三四五六"[date.getDay()];
        const monthDay = date.getMonth() + 1 + "月" + date.getDate() + "日";
        return {
          offset,
          day,
          future: day > today,
          list,
          planned,
          categories,
          tone,
          shortDate: monthDay + " " + weekday,
          title:
            weekday +
            " · " +
            (day.slice(0, 4) === today.slice(0, 4)
              ? ""
              : day.slice(0, 4) + "年") +
            monthDay,
          label: !expense && income ? "收入" : "净支出",
          value: ctx.fmt(expense || income),
        };
      }),
    [byDay, center, colors, ctx, scheduled, today],
  );
  const active = days[8];
  const neighbor = days[8 + Math.sign(position - center)];
  const tint = `color-mix(in srgb, ${active.tone}, ${neighbor.tone} ${Math.abs(position - center) * 100}%)`;

  function activate({ offset, list, planned, day, future }) {
    if (offset !== center) return select(offset);
    if (planned) return open("周期账单");
    if (list.length) return open("当日账单", day);
    edit(future ? { date: day, mode: "remind" } : { date: day });
  }

  return (
    <section
      className="home-stage"
      data-moving={moving}
      style={{ "--tone": tint }}
    >
      <div className="home-head flex items-center">
        <button
          className="home-day grow"
          data-date={active.day}
          onClick={() => select(0)}
        >
          <strong>{relativeDay(center)}</strong>
          <small>{active.title}</small>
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
      <div className="home-deck" {...handlers(false)}>
        {days.slice(3, 14).map((item) => (
          <button
            key={item.day}
            className="home-ticket"
            data-date={item.day}
            data-current={item === active}
            data-empty={!item.list.length}
            aria-hidden={item !== active}
            tabIndex={item === active ? 0 : -1}
            style={{ ...fan(item.offset - position), "--ticket": item.tone }}
            onClick={() => activate(item)}
          >
            <Paper item={item} readColor={readColor} />
          </button>
        ))}
      </div>
      <div className="home-ruler" {...handlers(true)}>
        {days.map((item) => (
          <button
            key={item.day}
            data-date={item.day}
            data-mark={item.planned ? "plan" : item.list.length ? "booked" : ""}
            aria-label={item.day}
            aria-current={item === active ? "date" : undefined}
            style={{
              width: spacing,
              transform: `translateX(${(item.offset - position) * spacing}px)`,
            }}
            onClick={() => select(item.offset)}
          >
            {item.day === today
              ? "今"
              : item.day.endsWith("-01")
                ? Number(item.day.slice(5, 7)) + "月"
                : Number(item.day.slice(-2))}
          </button>
        ))}
      </div>
    </section>
  );
}
