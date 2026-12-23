import { useEffect, useRef } from "react";

// Build a displacement texture only on resize. Neutral gray leaves the flat center
// untouched; the bevel samples progressively further inside the pill.
function lensMap(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d"),
    pixels = ctx.createImageData(w, h);
  const radius = h / 2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = x - Math.max(radius, Math.min(w - radius, x)),
        dy = y - radius;
      const r = Math.hypot(dx, dy) || 1;
      const rim = Math.min(
        1,
        Math.max(0, 1 - (radius - r) / Math.min(13, radius * 0.55)),
      );
      const strength = 118 * rim ** 1.6;
      const k = (y * w + x) * 4;
      pixels.data[k] = 128 - (strength * dx) / r;
      pixels.data[k + 1] = 128 - (strength * dy) / r;
      pixels.data[k + 3] = 255;
    }
  ctx.putImageData(pixels, 0, 0);
  return c.toDataURL();
}
export function Lens({ id, children, className = "", ...props }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const texture = el.querySelector("feImage");
    const observer = new ResizeObserver(() => {
      if (el.offsetWidth && el.offsetHeight)
        texture.setAttribute("href", lensMap(el.offsetWidth, el.offsetHeight));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      {...props}
      onPointerMove={(e) => {
        const el = e.currentTarget,
          box = el.getBoundingClientRect();
        el.style.setProperty(
          "--light-x",
          ((e.clientX - box.left) / box.width) * 100 + "%",
        );
      }}
      onPointerLeave={(e) => e.currentTarget.style.removeProperty("--light-x")}
      className={"lens " + className}
      ref={ref}
      style={{ "--optic": 'url("#' + id + '")', ...props.style }}
    >
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        style={{ position: "absolute" }}
      >
        <defs>
          <filter
            id={id}
            x="0"
            y="0"
            width="100%"
            height="100%"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              x="0"
              y="0"
              width="100%"
              height="100%"
              preserveAspectRatio="none"
              result="curve"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="curve"
              xChannelSelector="R"
              yChannelSelector="G"
              scale="32"
            />
          </filter>
        </defs>
      </svg>
      {children}
    </div>
  );
}
