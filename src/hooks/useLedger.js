import { useState, useEffect, useCallback } from "react";
import { Capacitor } from "@capacitor/core";
import bridge from "../services/autoBilling.ts";
import { commit, getAll, snapshot, initDefaultData } from "../services/db.js";
import { due, localDay } from "../services/ledger.js";
import { syncCaptures } from "../services/captures.js";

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
      requested = false,
      initialized = false;
    async function sync() {
      if (!live || document.hidden) return;
      if (working) {
        requested = true;
        return;
      }
      requested = false;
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
          await syncCaptures(incoming, {
            commit,
            getAll,
            refresh: async () => set(await snapshot()),
            acknowledge: (options) => bridge.acknowledgeTransactions(options),
            warn: fail,
          });
          const plans = (await getAll("plans")).filter(
            (p) => p.auto && !p.paused && p.next <= localDay(),
          );
          if (!plans.length) return;
          const rows = await getAll("transactions");
          const changes = [];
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
        });
      } catch (e) {
        if (live) fail(e.message);
      } finally {
        working = false;
        if (requested) void sync();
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
