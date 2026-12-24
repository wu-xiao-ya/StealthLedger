export const clamp = (value, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));

// The free edge is on the right. Vertical motion rotates its normal, while
// the signed horizontal displacement lets the user push the sheet back.
export function gesture(dx, dy, travel) {
  const distance = Math.max(0, -dx);
  const angle = clamp(Math.atan2(-dy, distance + 18), -1.21, 1.21);
  return {
    angle,
    progress: clamp(distance / travel),
  };
}

export function releaseTarget(progress, velocity) {
  return progress + clamp(velocity * 125, -0.43, 0.43) > 0.46 ? 1 : 0;
}

export function fold(width, height, progress, angle) {
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  const span = width * nx + height * Math.abs(ny);
  const edge = width * nx + height * Math.max(0, ny) - span * progress;
  const radius = Math.min(
    17,
    (span * progress) / Math.PI,
    span * (1 - progress),
  );
  const reach = 3 * Math.hypot(width, height);
  function clip(side) {
    const point = (u, v) => `${u * nx - v * ny}px ${u * ny + v * nx}px`;
    return `polygon(${point(edge, reach)}, ${point(edge, -reach)}, ${point(side * reach, -reach)}, ${point(side * reach, reach)})`;
  }
  return { nx, ny, edge, radius, attached: clip(-1), exposed: clip(1) };
}
