import { Lens } from "./components/Lens";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  Archive,
  Tags,
  FolderDown,
  Notebook,
  ChartPie,
  Repeat,
  ShieldCheck,
  House,
  CalendarDays,
  Wallet,
  ChartNoAxesCombined,
  Plus,
  Settings,
  Search as Magnifier,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  X,
  Trash2,
} from "lucide-react";
import { useLedger, native } from "./hooks/useLedger";
import bridge from "./services/autoBilling.ts";
import {
  booked,
  localDay,
  amount,
  money,
  totals,
  cents,
} from "./services/ledger";
import { Calendar, Plans, Report } from "./components/Views";
import { Overview } from "./components/Home";
import { Wallet as Cards, AccountEditor } from "./components/Wallet";
import { Editor, Rows } from "./components/Entries";
import { History } from "./components/History";
import { Search, DataTools } from "./components/DataTools";
import CategoryManager from "./components/CategoryManager";
import BudgetTracker from "./components/BudgetTracker";
import pkg from "../package.json";

const tabs = [
  ["概览", House, Overview],
  ["日历", CalendarDays, Calendar],
  ["记账", Plus],
  ["钱包", Wallet, Cards],
  ["报告", ChartNoAxesCombined, Report],
];
function Preferences({ ctx }) {
  const { open, run, save, data, options } = ctx;
  const update = (key, value) =>
    run(async () => {
      await save([["settings", { key, value }]]);
      if (key === "private") ctx.resetMask();
    });
  return (
    <div className="stack preferences">
      <section>
        <label>
          外观
          <select
            value={options.theme || "system"}
            onChange={(e) => update("theme", e.target.value)}
          >
            <option value="system">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
          </select>
        </label>
        <label>
          揭膜后自动贴回
          <select
            value={options.peelSeconds ?? 5}
            onChange={(e) => update("peelSeconds", Number(e.target.value))}
          >
            {[5, 15, 30, 0].map((s) => (
              <option key={s} value={s}>
                {s ? s + " 秒" : "手动贴回"}
              </option>
            ))}
          </select>
        </label>
        {Object.entries({
          still: "减少动态效果",
          plain: "减少透明度与折射",
          private: "默认隐藏金额",
        }).map(([k, v]) => (
          <label className="line" key={k}>
            <span className="grow">{v}</span>
            <input
              type="checkbox"
              checked={!!options[k]}
              onChange={(e) => update(k, e.target.checked)}
            />
          </label>
        ))}
      </section>
      <section>
        <button onClick={() => open("历史账单检查")}>
          <ShieldCheck />
          一键检查历史账单 <ChevronRight size={16} />
        </button>
        {["全部流水", "导入与备份", "分类管理", "预算", "周期账单"].map(
          (s, i) => {
            const Icon = [Notebook, FolderDown, Tags, ChartPie, Repeat][i];
            return (
              <button key={s} onClick={() => open(s)}>
                <Icon />
                {s}
                <ChevronRight size={16} />
              </button>
            );
          },
        )}
      </section>
      {data.templates.length > 0 && (
        <h2>
          <Archive size={16} /> 模板
        </h2>
      )}
      {data.templates.map((t) => (
        <button
          key={t.id}
          onClick={() =>
            confirm("移除此模板？") &&
            run(() => save([["templates", t.id, "delete"]]))
          }
        >
          {t.entry.merchant}
          <Trash2 size={16} />
        </button>
      ))}
      {native && (
        <>
          <h2>自动记账</h2>
          <small>微信与支付宝 · 无障碍{ctx.active ? "已开启" : "未开启"}</small>
          {Object.entries({
            openAccessibilitySettings: "无障碍服务",
            openNotificationListenerSettings: "通知访问",
            requestIgnoreBatteryOptimizations: "电池优化",
            openAutoStartSettings: "自启动",
            openAppSystemSettings: "应用信息",
          }).map(([key, title]) => (
            <button key={key} onClick={() => run(() => bridge[key]())}>
              {title}
              <ChevronRight size={16} />
            </button>
          ))}
        </>
      )}
      <small>影记 · {pkg.version.split("-")[0]}</small>
    </div>
  );
}
function Sheet({ ctx, title, arg }) {
  const { data, rows, save, run, fmt, edit } = ctx;
  const cat = (c, saved) =>
    run(async () => {
      await save([["categories", c]]);
      saved?.();
    });
  switch (title) {
    case "设置":
      return <Preferences ctx={ctx} />;
    case "记账":
    case "账单详情":
      return <Editor ctx={ctx} initial={arg} />;
    case "待核对":
      return <Rows ctx={ctx} items={rows.filter((t) => t.pending)} />;
    case "历史账单检查":
      return <History ctx={ctx} />;
    case "全部流水":
      return <Search ctx={ctx} filter={arg} />;
    case "导入与备份":
      return <DataTools ctx={ctx} />;
    case "当日账单":
      return (
        <>
          <h2>{arg}</h2>
          <Rows
            ctx={ctx}
            items={rows.filter((t) => t.date === arg && !t.pending)}
          />
          <button
            className="primary"
            onClick={() =>
              arg > ctx.today
                ? edit({ date: arg, mode: "remind" })
                : edit({ date: arg })
            }
          >
            {arg > ctx.today ? "计划账单" : "补记一笔"}
          </button>
        </>
      );
    case "调余额":
      return <AccountEditor ctx={ctx} account={arg} adjust />;
    case "新增账户":
    case "添加账户":
    case "编辑账户":
      return <AccountEditor ctx={ctx} account={arg} />;
    case "周期账单":
      return <Plans ctx={ctx} />;
    case "分类管理":
      return (
        <div>
          <CategoryManager
            categories={data.categories.filter((c) => !c.hidden)}
            transactions={rows}
            onAdd={cat}
            onUpdate={cat}
            onDelete={(id) => cat({ ...ctx.category(id), hidden: true })}
          />
          {data.categories
            .filter((c) => c.hidden)
            .map((c) => (
              <button key={c.id} onClick={() => cat({ ...c, hidden: false })}>
                恢复 {c.name}
              </button>
            ))}
        </div>
      );
    case "预算":
      return (
        <>
          <div>
            <BudgetTracker
              budgets={data.budgets}
              categories={data.categories.filter((c) => !c.hidden)}
              onSetBudget={(b) =>
                run(() => {
                  cents(b.amount);
                  return save([["budgets", b]]);
                })
              }
              onDeleteBudget={(id) =>
                run(() => save([["budgets", id, "delete"]]))
              }
            />
          </div>
          {data.budgets.map((b) => {
            const prefix =
              b.period === "monthly" ? ctx.month : ctx.month.slice(0, 4);
            const left =
              amount(b) -
              totals(
                rows.filter(
                  (r) =>
                    r.date.startsWith(prefix) && r.category === b.categoryId,
                ),
              ).expense;
            return (
              <p key={b.id} className={left < 0 ? "danger" : ""}>
                {ctx.category(b.categoryId)?.name} · {prefix}{" "}
                {left < 0 ? "超支" : "剩余"} {fmt(Math.abs(left))}
              </p>
            );
          })}
        </>
      );
  }
}
export default function App() {
  const ledger = useLedger(),
    { data, error, fail } = ledger;
  const today = localDay();
  const [month, setMonth] = useState(today.slice(0, 7)),
    [page, go] = useState(0),
    [sheet, setSheet] = useState(null);
  const [toast, notify] = useState(null),
    [mask, hide] = useState(null),
    [dark, setDark] = useState(
      matchMedia("(prefers-color-scheme:dark)").matches,
    );
  const lock = useRef(false),
    scroll = useRef([]),
    timer = useRef();
  const options = useMemo(
    () => Object.fromEntries(data?.settings.map((s) => [s.key, s.value]) || []),
    [data],
  );
  const rows = useMemo(
    () =>
      [...(data?.transactions || [])].sort((a, b) =>
        (b.date + b.time).localeCompare(a.date + a.time),
      ),
    [data],
  );
  const items = useMemo(
    () => rows.filter((t) => booked(t) && t.date.startsWith(month)),
    [month, rows],
  );
  const hidden = mask ?? options.private ?? false;
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme:dark)");
    const update = () => setDark(media.matches);
    const back = () => {
      setSheet(null);
      fail("");
    };
    const reset = () => {
      if (document.hidden) {
        hide((v) => (v === true ? true : null));
        if (options.private) setSheet(null);
      }
    };
    window.addEventListener("popstate", back);
    document.addEventListener("visibilitychange", reset);
    media.addEventListener("change", update);
    return () => {
      window.removeEventListener("popstate", back);
      document.removeEventListener("visibilitychange", reset);
      media.removeEventListener("change", update);
    };
  }, [options.private, fail]);
  useEffect(() => {
    document.body.style.overflow = sheet ? "hidden" : "";
  }, [sheet]);
  if (!data) return <main>{error || "影记 · 正在读取账本"}</main>;
  function open(title, arg) {
    if (
      hidden &&
      ["调余额", "编辑账户", "预算", "导入与备份", "历史账单检查"].includes(
        title,
      )
    )
      return fail("请先显示金额");
    if (!sheet) history.pushState({ sheet: true }, "");
    fail("");
    setSheet({ title, arg, key: Date.now() });
  }
  function close() {
    setSheet(null);
    if (history.state?.sheet) history.back();
  }
  async function run(action, message, undo) {
    if (lock.current) return;
    lock.current = true;
    fail("");
    try {
      await action();
      if (message) {
        notify({ message, undo });
        clearTimeout(timer.current);
        timer.current = setTimeout(() => notify(null), 3800);
      }
    } catch (e) {
      fail(e.message || "保存失败");
    } finally {
      lock.current = false;
    }
  }
  const [year, m] = month.split("-").map(Number);
  const shift = (n) =>
    setMonth(localDay(new Date(year, m - 1 + n, 1)).slice(0, 7));
  const ctx = {
    ...ledger,
    shift,
    showWallet: () => go(3),
    setMonth,
    data,
    items,
    today,
    rows,
    options,
    month,
    days: new Date(year, m, 0).getDate(),
    open,
    close,
    run,
    hidden,
    toggleHidden: () => hide(!hidden),
    resetMask: () => hide(null),
    fmt: (n) => (hidden ? "••••" : money(n)),
    edit: (t) =>
      hidden && t?.id
        ? fail("请先显示金额再编辑账单")
        : open(t?.id ? "账单详情" : "记账", t),
    account: (id) => data.accounts.find((a) => a.id === id),
    category: (id) => data.categories.find((c) => c.id === id),
  };
  const Page = tabs[page][2];
  return (
    <div
      className={
        "app " +
        (options.theme === "dark" ||
        ((!options.theme || options.theme === "system") && dark)
          ? "dark "
          : "") +
        (options.still ? "still " : "") +
        (options.plain ? "plain" : "")
      }
    >
      <main data-page={page}>
        {page !== 0 && (
          <header className="line">
            {page === 3 ? (
              <h2 className="grow">钱包</h2>
            ) : (
              <Lens id="monthLens" className="date">
                <button title="上月" onClick={() => shift(-1)}>
                  <ChevronLeft size={17} />
                </button>
                <button onClick={() => setMonth(today.slice(0, 7))}>
                  {year} 年 {m} 月
                </button>
                <button title="下月" onClick={() => shift(1)}>
                  <ChevronRight size={17} />
                </button>
              </Lens>
            )}
            <Lens id="toolsLens" className="tools">
              <button title="隐藏或显示金额" onClick={ctx.toggleHidden}>
                {hidden ? <EyeOff /> : <Eye />}
              </button>

              <button title="设置" onClick={() => open("设置")}>
                <Settings />
              </button>
            </Lens>
          </header>
        )}
        <Page ctx={ctx} />
      </main>
      <div className="nav-wrap">
        <Lens className="dock" id="dockLens">
          <nav style={{ "--page": page }}>
            {tabs.map(([title, Icon], i) => (
              <button
                key={title}
                className={i === 2 ? "add" : ""}
                aria-label={title}
                aria-current={page === i}
                onClick={() => {
                  if (i === 2) return ctx.edit();
                  scroll.current[page] = scrollY;
                  go(i);
                  requestAnimationFrame(() =>
                    scrollTo(0, scroll.current[i] || 0),
                  );
                }}
              >
                <Icon size={i === 2 ? 28 : 21} />
                {i !== 2 && title}
              </button>
            ))}
          </nav>
        </Lens>
        <Lens className="search-lens" id="searchLens">
          <button title="搜索" onClick={() => open("全部流水")}>
            <Magnifier size={22} />
          </button>
        </Lens>
      </div>
      {sheet && (
        <div
          className="shade"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <section
            key={sheet.key}
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={sheet.title}
          >
            <header className="line">
              <h2 className="grow">{sheet.title}</h2>
              <button title="关闭" onClick={close}>
                <X />
              </button>
            </header>
            <Sheet ctx={ctx} title={sheet.title} arg={sheet.arg} />
          </section>
        </div>
      )}
      {(toast || error) && (
        <aside className="toast" role="status">
          {error || toast.message}
          {!error && toast.undo && (
            <button
              onClick={() => {
                run(toast.undo);
                notify(null);
              }}
            >
              撤销
            </button>
          )}
          <button
            title="关闭提示"
            onClick={() => {
              fail("");
              notify(null);
            }}
          >
            <X size={16} />
          </button>
        </aside>
      )}
    </div>
  );
}
