import { reference } from "../services/reference.js";
import { useState } from "react";
import Papa from "papaparse";
import { Rows } from "./Entries";
import {
  candidate,
  merchantName,
  cents,
  localDay,
  platform,
  amount,
  uid,
  validDate,
  validate,
  kinds,
} from "../services/ledger";
import { tables } from "../services/db";
import { native } from "../hooks/useLedger";
import bridge from "../services/autoBilling.ts";

export function Search({ ctx, filter = {} }) {
  const [q, set] = useState(filter);
  const field = (k) => ({
    value: q[k] || "",
    onChange: (e) => set({ ...q, [k]: e.target.value }),
  });
  const list = ctx.rows.filter(
    (t) =>
      !t.pending &&
      (!q.category || q.category === t.category) &&
      (!q.account ||
        (q.account === "none"
          ? !t.account
          : [t.account, t.to].includes(q.account))) &&
      (!q.from || t.date >= q.from) &&
      (!q.until || t.date <= q.until) &&
      (!q.term ||
        [t.merchant, t.note, platform[t.platform], t.date]
          .join(" ")
          .includes(q.term)) &&
      (!q.min || amount(t) >= 100 * q.min) &&
      (!q.max || amount(t) <= 100 * q.max) &&
      (!q.source || t.source === q.source),
  );
  return (
    <div className="stack">
      <input placeholder="搜索商户、备注、日期" {...field("term")} />
      <div className="pair">
        <select {...field("category")}>
          <option value="">全部分类</option>
          {ctx.data.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select {...field("account")}>
          <option value="">全部账户</option>
          <option value="none">未分配</option>
          {ctx.data.accounts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="pair">
        <input type="date" {...field("from")} />
        <input type="date" {...field("until")} />
      </div>
      <div className="pair">
        <input type="number" placeholder="最低金额" {...field("min")} />
        <input type="number" placeholder="最高金额" {...field("max")} />
      </div>
      <select {...field("source")}>
        <option value="">全部来源</option>
        {[...new Set(ctx.rows.map((t) => t.source).filter(Boolean))].map(
          (s) => (
            <option key={s} value={s}>
              {{
                plan: "周期",
                import: "导入",
                manual: "手动",
                notification: "通知",
                accessibility: "无障碍",
                auto: "自动",
              }[s] || s}
            </option>
          ),
        )}
      </select>
      <small>{list.length} 笔</small>
      <Rows ctx={ctx} items={list} />
    </div>
  );
}
async function download(base64, filename) {
  if (native) return bridge.exportXlsx({ base64, filename });
  const a = document.createElement("a");
  a.download = filename;
  a.href = "data:application/octet-stream;base64," + base64;
  a.click();
}
function backup(data) {
  const blob = new Blob([JSON.stringify({ schema: 2, data })]);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(
        download(
          reader.result.split(",")[1],
          "影记备份-" + Date.now() + ".json",
        ),
      );
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
async function excel(ctx) {
  const x = await import("xlsx");
  const book = x.utils.book_new();
  const list = ctx.rows
    .filter((t) => !t.pending)
    .map((t) => ({
      日期: t.date,
      时间: t.time,
      类型: kinds[t.type],
      商户: merchantName(t.merchant),
      金额: amount(t) / 100,
      分类: ctx.category(t.category)?.name,
      账户: ctx.account(t.account)?.name,
      备注: t.note,
    }));
  x.utils.book_append_sheet(book, x.utils.json_to_sheet(list), "流水");
  return download(
    x.write(book, { bookType: "xlsx", type: "base64" }),
    "影记-" + localDay() + ".xlsx",
  );
}
async function parseBill(text, rows) {
  const lines = Papa.parse(text, { skipEmptyLines: true, delimiter: "," }).data;
  const head = lines.findIndex(
    (l) =>
      l.some((s) => s.includes("交易时间")) &&
      l.some((s) => s.includes("金额")),
  );
  if (head < 0) throw Error("未找到微信或支付宝交易表头");
  const header = lines[head].map((s) => s.trim());
  const platform =
    header.includes("交易单号") || header.includes("当前状态")
      ? "wechat"
      : "alipay";
  const added = [],
    ids = new Set(
      await Promise.all(
        rows
          .map((r) => r.external)
          .filter(Boolean)
          .map(reference),
      ),
    );
  let skipped = 0;
  for (const line of lines.slice(head + 1)) {
    const read = (re) =>
      (line[header.findIndex((s) => re.test(s))] || "").trim();
    const when = read(/交易时间/).replaceAll("/", "-"),
      day = when.slice(0, 10);
    const direction = read(/收.支|收支/),
      state = read(/状态/);
    const raw = read(/金额/).replace(/[¥￥,\s]/g, "");
    const ref = read(/交易单号|交易订单号|^交易号$/);
    const external = ref ? await reference(platform + ":" + ref) : "";
    if (
      !validDate(day) ||
      !["收入", "支出"].includes(direction) ||
      /失败|关闭|撤销|未支付/.test(state) ||
      !Number(raw) ||
      ids.has(external)
    ) {
      skipped++;
      continue;
    }
    const entry = candidate(
      {
        id: uid(),
        external,
        type: direction === "收入" ? "income" : "expense",
        date: day,
        time: when.slice(11, 19) || "00:00",
        amount: cents(raw) / 100,
        source: "import",
        merchant: read(/交易对方|商户名称/),
        platform,
      },
      rows,
    );
    if (/退款/.test(state + read(/交易类型/))) entry.pending = "退款待关联";
    if (external) ids.add(external);
    added.push(entry);
  }
  return { added, skipped };
}

export function DataTools({ ctx }) {
  const [preview, set] = useState(null);
  const { run, rows, data, save, close } = ctx;
  async function load(file) {
    if (!file) return;
    const bytes = await file.arrayBuffer();
    let text = new TextDecoder().decode(bytes);
    if (file.name.toLowerCase().endsWith(".json")) {
      const backupFile = JSON.parse(text);
      const d = backupFile.data;
      if (
        backupFile.schema !== 2 ||
        !tables.every((k) => Array.isArray(d?.[k]))
      )
        throw Error("不是影记 2.0 备份");
      if (
        !d.categories.length ||
        d.accounts.some(
          (a) => !Number.isSafeInteger(a.opening) || typeof a.name !== "string",
        )
      )
        throw Error("备份数据不完整");
      for (const t of d.transactions) {
        if (
          typeof t.date !== "string" ||
          typeof t.merchant !== "string" ||
          !Number.isFinite(amount(t))
        )
          throw Error("流水数据异常");
        if (!t.pending) validate(t, d.transactions, d.accounts);
      }
      for (const p of [...d.plans, ...d.templates])
        validate(p.entry, d.transactions, d.accounts);
      for (const p of d.plans)
        if (
          !validDate(p.next) ||
          (p.period !== undefined &&
            !["weekly", "monthly"].includes(p.period)) ||
          !(p.anchor >= 1 && p.anchor <= 31) ||
          !p.entry
        )
          throw Error("计划无效");
      if (
        !confirm(
          "将替换本机全部记录为备份中的 " +
            d.transactions.length +
            " 笔。先在下载目录保留当前明文备份，继续？",
        )
      )
        return;
      await backup(data);
      await save(
        tables.flatMap((k) => d[k].map((v) => [k, v, "add"])),
        true,
      );
      close();
      return;
    }
    if (text.includes("�")) text = new TextDecoder("gb18030").decode(bytes);
    set(await parseBill(text, rows));
  }
  return (
    <div className="stack">
      <small>导出文件包含明文金额和交易信息，请妥善保管。</small>
      <button onClick={() => run(() => backup(data), "已导出备份")}>
        导出完整备份 · JSON
      </button>
      <button onClick={() => run(() => excel(ctx), "已导出流水")}>
        导出已入账流水 · Excel
      </button>
      <label>
        导入微信 / 支付宝 CSV 或恢复 JSON
        <input
          type="file"
          accept=".csv,.json"
          onChange={(e) => {
            const f = e.target.files[0];
            e.target.value = "";
            set(null);
            run(() => load(f));
          }}
        />
      </label>
      {preview && (
        <>
          <p>
            新增 {preview.added.filter((t) => !t.pending).length} · 待核对{" "}
            {preview.added.filter((t) => t.pending).length} · 忽略{" "}
            {preview.skipped}
          </p>
          {preview.added.slice(0, 6).map((t) => (
            <small key={t.id}>
              {t.date} · {merchantName(t.merchant)} {ctx.fmt(amount(t))} {t.pending}
            </small>
          ))}
          <button
            className="primary"
            disabled={!preview.added.length}
            onClick={() =>
              run(async () => {
                const id = uid();
                await save([
                  ["batches", { id, date: localDay() }],
                  ...preview.added.map((t) => [
                    "transactions",
                    { ...t, batch: id },
                    "add",
                  ]),
                ]);
                close();
              }, "已导入")
            }
          >
            确认导入
          </button>
        </>
      )}
      {data.batches.map((b) => (
        <button
          key={b.id}
          onClick={() =>
            run(async () => {
              const list = rows.filter((t) => t.batch === b.id);
              if (
                list.some(
                  (t) => t.modified || rows.some((r) => r.original === t.id),
                )
              )
                throw Error("包含已修改或已退款的流水，请逐笔处理");
              if (confirm("撤销这批 " + list.length + " 笔？"))
                await save([
                  ["batches", b.id, "delete"],
                  ...list.map((t) => ["transactions", t.id, "delete"]),
                ]);
            })
          }
        >
          撤销 {b.date} 导入 · {rows.filter((r) => r.batch === b.id).length} 笔
        </button>
      ))}
    </div>
  );
}
