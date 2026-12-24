export function CategoryImage({ category, size = 32, children }) {
  const src = category?.image;
  if (typeof src !== "string" || !src.startsWith("data:image/png;base64,"))
    return children ?? null;
  return (
    <img
      alt=""
      src={src}
      style={{
        width: size,
        height: size,
        borderRadius: size / 4,
        objectFit: "contain",
        flexShrink: 0,
      }}
    />
  );
}
