import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, EyeOff, Layers } from "lucide-react";
import { balance } from "../services/ledger.js";
import { reduced, spring, tick, tracker } from "../motion.js";
import { clamp, fold, gesture, releaseTarget } from "./PeelGeometry.js";
import { renderer } from "./PeelRenderer.js";
import "./peel.css";

function measure(host) {
  const { clientWidth: width, clientHeight: height } = host;
  const styles = getComputedStyle(host);
  const tint = getComputedStyle(host.querySelector(".peel-glass"))
    .color.match(/\d+/g)
    .slice(0, 3)
    .map(Number);
  return {
    width,
    height,
    tint,
    corner: parseFloat(styles.borderTopLeftRadius) || 18,
    pad: Math.ceil(Math.hypot(width, height) * 0.74),
    scale: Math.min(1.75, window.devicePixelRatio || 1),
  };
}

function Film({ ctx, account, rows }) {
  const [phase, setPhase] = useState("closed");
  const host = useRef(null);
  const drawing = useRef(null);
  const controls = useRef(null);
  const seconds = ctx.options.peelSeconds ?? 5;

  useLayoutEffect(() => {
    const root = host.current;
    let surface, size, pointer, cancel, timer;
    let progress = 0;
    let angle = 0.48;
    let suppressClick = false;

    function stop() {
      clearTimeout(timer);
      cancel?.();
      cancel = null;
      pointer = null;
    }

    function finish(target) {
      stop();
      progress = target;
      surface?.reset();
      root.style.removeProperty("--attached");
      root.style.removeProperty("--exposed");
      setPhase(target ? "open" : "closed");
      if (target && seconds > 0)
        timer = setTimeout(() => finish(0), seconds * 1000);
    }

    function paint(value) {
      progress = clamp(value);
      const shape = fold(size.width, size.height, progress, angle);
      root.style.setProperty("--attached", shape.attached);
      root.style.setProperty("--exposed", shape.exposed);
      if (!reduced()) {
        surface ??= renderer(drawing.current);
        surface.paint(size, shape);
      }
    }

    function settle(target, velocity = 0) {
      stop();
      if (target === progress || reduced()) {
        finish(target);
        return;
      }
      setPhase("moving");
      cancel = spring({
        from: progress,
        to: target,
        velocity: clamp(velocity, -0.005, 0.005),
        update: paint,
        done: () => finish(target),
      });
    }

    function hide() {
      suppressClick = true;
      finish(0);
    }

    controls.current = {
      hide,
      start(event) {
        if (!event.isPrimary || event.button !== 0) return;
        stop();
        suppressClick = false;
        size = measure(root);
        const localX = event.clientX - root.getBoundingClientRect().left;
        const room = progress > 0.5 ? size.width - localX : localX;
        pointer = {
          x: event.clientX,
          y: event.clientY,
          id: event.pointerId,
          travel: clamp(room, 90, size.width * 0.85),
          initial: progress,
          history: tracker(),
          angle,
        };
        pointer.history.push(progress, event.timeStamp);
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      move(event) {
        if (event.pointerId !== pointer?.id) return;
        const dx = event.clientX - pointer.x;
        if (!suppressClick && Math.abs(dx) < 5) return;
        suppressClick = true;
        const dy = event.clientY - pointer.y;
        const drag = gesture(
          dx - pointer.initial * pointer.travel,
          dy,
          pointer.travel,
        );
        angle = pointer.initial
          ? pointer.angle + Math.atan2(-dy, size.width)
          : drag.angle;
        angle = clamp(angle, -1.21, 1.21);
        pointer.history.push(drag.progress, event.timeStamp);
        setPhase("moving");
        paint(drag.progress);
      },
      end(event) {
        if (pointer?.id !== event.pointerId) return;
        if (!suppressClick) {
          pointer = null;
          return;
        }
        pointer.history.push(progress, event.timeStamp);
        const speed = pointer.history.velocity();
        const target = releaseTarget(progress, speed);
        if (target) tick();
        settle(target, speed);
      },
      lost(event) {
        if (pointer?.id === event.pointerId) hide();
      },
      tap(event) {
        if (event.detail && suppressClick) return;
        size = measure(root);
        if (!progress) angle = 0.48;
        settle(progress ? 0 : 1);
      },
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", hide);
    window.addEventListener("pagehide", hide);
    window.addEventListener("resize", hide);
    return () => {
      stop();
      surface?.dispose();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("resize", hide);
    };
  }, [seconds]);

  const shown = phase === "open";
  const amount =
    phase !== "closed" && !ctx.hidden
      ? "¥ " + ctx.fmt(balance(account, rows))
      : "";
  return (
    <div className="peel" data-phase={phase} ref={host}>
      <div className="peel-balance" aria-hidden="true">
        <span>
          {account.debt ? "账户净值" : "余额"}{" "}
          {shown ? <EyeOff size={15} /> : <Layers size={15} />}
        </span>
        <strong
          style={{
            fontSize: amount.length > 15 ? 18 : amount.length > 11 ? 23 : 30,
          }}
        >
          {amount}
        </strong>
      </div>
      <div className="peel-glass" aria-hidden="true">
        <span className="peel-hint">
          {ctx.hidden ? (
            <>
              <EyeOff size={15} />
              余额已隐藏
            </>
          ) : (
            <>
              <ArrowLeft size={16} />
              滑动撕膜查看余额
            </>
          )}
        </span>
      </div>
      <div className="peel-canvas" aria-hidden="true" ref={drawing} />
      <button
        type="button"
        className="peel-touch"
        disabled={ctx.hidden}
        aria-label={shown ? amount + "，贴回保护膜" : "揭膜查看余额"}
        onPointerDown={(event) => controls.current.start(event)}
        onPointerMove={(event) => controls.current.move(event)}
        onPointerUp={(event) => controls.current.end(event)}
        onPointerCancel={() => controls.current.hide()}
        onLostPointerCapture={(event) => controls.current.lost(event)}
        onClick={(event) => controls.current.tap(event)}
        onBlur={() => controls.current.hide()}
      >
        {shown && (
          <span>
            <Layers size={15} />
            贴回
          </span>
        )}
      </button>
    </div>
  );
}

export default function PeelFilm(props) {
  return (
    <Film
      key={`${props.account.id}:${props.ctx.hidden}:${props.ctx.options.peelSeconds}`}
      {...props}
    />
  );
}
