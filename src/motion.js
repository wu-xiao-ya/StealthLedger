export const reduced = () =>
  !!document.querySelector(".still") ||
  matchMedia("(prefers-reduced-motion: reduce)").matches;
let lastTick = -Infinity;
export function tick() {
  const now = performance.now();
  if (now - lastTick > 68 && !reduced()) {
    navigator.vibrate?.(7);
    lastTick = now;
  }
}
export function tracker() {
  const samples = [];
  return {
    push(value, t = performance.now()) {
      samples.push({ value, t });
      while (samples.length > 1 && samples[0].t < t - 100) samples.shift();
    },
    velocity() {
      const first = samples[0],
        last = samples.at(-1);
      return first && last.t > first.t
        ? (last.value - first.value) / (last.t - first.t)
        : 0;
    },
  };
}
// Analytic damped oscillator. Use elapsed time rather than per-frame increments.
export function spring({ from, to, velocity = 0, update, done }) {
  const start = performance.now(),
    delta = from - to;
  let id;
  function frame(time) {
    const t = Math.max(0, time - start);
    const offset =
      Math.exp(-0.019 * t) *
      (delta * Math.cos(0.012 * t) +
        ((velocity + 0.019 * delta) / 0.012) * Math.sin(0.012 * t));
    if (t >= 420 || (t > 260 && Math.abs(offset) < 0.0005)) {
      update(to);
      done?.();
    } else {
      update(to + offset);
      id = requestAnimationFrame(frame);
    }
  }
  if (reduced()) {
    update(to);
    done?.();
  } else id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
}
export function snapIndex(stops, y, velocity) {
  const projected = y + Math.min(3, Math.max(-3, velocity)) * 155;
  return stops.reduce(
    (best, stop, i) =>
      Math.abs(stop - projected) < Math.abs(stops[best] - projected) ? i : best,
    0,
  );
}
