import { cents } from "./ledger.js";

export function calculate(expression) {
  const terms = expression.trim().split(/([+-])/);
  let total = cents(terms[0]);
  for (let i = 1; i < terms.length; i += 2) {
    const value = cents(terms[i + 1]);
    total += terms[i] === "+" ? value : -value;
    if (!Number.isSafeInteger(total)) throw Error("金额过大");
  }
  if (total < 0) throw Error("计算结果不能为负数");
  if (total >= 1e13) throw Error("金额整数部分最多 11 位");
  return total;
}

export function pressKey(expression, key) {
  if (key === "<") return expression.slice(0, -1);
  if (key === "=") return (calculate(expression) / 100).toFixed(2);
  if (key === "+" || key === "-") {
    if (!expression) return "";
    return expression.replace(/[+.-]$/, "") + key;
  }
  const term = expression.split(/[+-]/).at(-1);
  const next = key === "." && !term ? "0." : term + key;
  return /^\d{1,11}(\.\d{0,2})?$/.test(next)
    ? expression.slice(0, expression.length - term.length) + next
    : expression;
}
