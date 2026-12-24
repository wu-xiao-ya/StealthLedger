import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { money } from "../src/services/ledger.js";

test("day stack keeps calendar, tickets and ruler aligned across New Year", async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: DayStack } = await server.ssrLoadModule(
    "/src/components/DayStack.jsx",
  );
  const today = "2026-12-31";
  const lunch = {
    date: today,
    category: "food",
    merchant: "Lunch",
    type: "expense",
    cents: 3099,
  };
  const ctx = {
    today,
    rows: [
      lunch,
      { ...lunch, date: "2027-01-01", pending: true, merchant: "Pending" },
    ],
    data: {
      plans: [
        { next: "2027-01-01", entry: { ...lunch, merchant: "Planned" } },
        {
          next: "2027-01-02",
          paused: true,
          entry: { ...lunch, merchant: "Paused" },
        },
      ],
    },
    category: (id) => ({ id, icon: "Coffee", color: "#bc6532" }),
    fmt: money,
  };
  const render = () => renderToStaticMarkup(createElement(DayStack, { ctx }));
  const html = render();
  assert.match(html, /data-date="2026-12-31" data-current="true"/);
  assert.match(html, /data-date="2026-12-31" data-mark="booked"/);
  assert.match(html, /data-date="2027-01-01" data-mark="plan"/);
  assert.match(html, /data-date="2027-01-02" data-mark=""/);
  assert.match(html, /Planned/);
  assert.doesNotMatch(html, /Pending|Paused/);
  assert.match(html, /--tone:color-mix\(in srgb, #bc6532/);
  assert.match(html, />30<span>\.99/);
  ctx.hidden = true;
  ctx.fmt = () => "••••";
  const hidden = render();
  assert.match(hidden, /••••/);
  assert.doesNotMatch(hidden, /\.99/);
});
