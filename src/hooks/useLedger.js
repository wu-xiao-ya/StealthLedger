import { useState, useEffect, useCallback } from "react";
import { Capacitor } from "@capacitor/core";
import bridge from "../services/autoBilling.ts";
import { commit, getAll, snapshot, initDefaultData } from "../services/db.js";
import { candidate, due, localDay } from "../services/ledger.js";

let tail = Promise.resolve();
function serial(action) {
  const result = tail.then(action);
  tail = result.catch(() => {});
  return result;
}
export const native = Capacitor.isNativePlatform();
export function useLedger() {
  const [data, set] = useState(null);
  const [error, fail] = useState("");
  const [active, status] = useState(null);
  const save = useCallback(
    (changes, replace = false) =>
      serial(async () => {
        await commit(changes, replace);
        set(await snapshot());
      }),
    [],
  );
  useEffect(() => {
    let live = true,
      timer,
      working = false,
      initialized = false;
    async function sync() {
      if (!live || working || document.hidden) return;
      working = true;
      try {
        if (!initialized)
          await serial(async () => {
            await initDefaultData();
            if (live) set(await snapshot());
            initialized = true;
          });
        if (!live) return;
        if (native)
          status(
            (
              await bridge
                .isAccessibilityEnabled()
                .catch(() => ({ enabled: false }))
            ).enabled,
          );
        const incoming = native
          ? (await bridge.getPendingTransactions()).transactions
          : [];
        await serial(async () => {
          if (!live) return;

          const plans = (await getAll("plans")).filter(
            (p) => p.auto && !p.paused && p.next <= localDay(),
          );
          if (!plans.length && !incoming.length) return;
          const rows = await getAll("transactions");
          const seen = new Set((await getAll("events")).map((e) => e.id));
          const changes = [];
          for (const raw of incoming) {
            if (seen.has(raw.id)) continue;
            seen.add(raw.id);
            changes.push(["events", { id: raw.id }, "add"]);
            if (rows.some((r) => r.id === raw.id)) continue;
            const t = candidate(raw, rows);
            changes.push(["transactions", t, "add"]);
            rows.push(t);
          }
          for (let plan of plans) {
            for (let n = 0; n < 120 && plan.next <= localDay(); n++) {
              const ops = due(plan, rows);
              changes.push(...ops);
              rows.push(ops[0][1]);
              plan = ops[1][1];
            }
          }
          if (changes.length) {
            await commit(changes);
            set(await snapshot());
          }
          if (incoming.length)
            await bridge.acknowledgeTransactions({
              ids: incoming.map((t) => t.id),
            });
        });
      } catch (e) {
        if (live) fail(e.message);
      } finally {
        working = false;
      }
    }
    const listener = native ? bridge.addListener("queued", sync) : null;
    sync();
    timer = setInterval(sync, 30000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      live = false;
      listener?.then((handle) => handle.remove());
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return { data, save, error, fail, active };
}
