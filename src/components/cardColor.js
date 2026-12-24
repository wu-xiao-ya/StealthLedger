export const palette = [
  "#2264cb",
  "#008573",
  "#a84463",
  "#664abc",
  "#ba561b",
  "#334458",
];
export function cardColor(account, index) {
  return /^#[0-9a-f]{6}$/i.test(account?.color)
    ? account.color
    : palette[index % palette.length];
}
