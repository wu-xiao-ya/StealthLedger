import { useRef, useState } from "react";
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  CircleDollarSign,
  CreditCard,
  ImagePlus,
  Plus,
  Settings2,
  Trash2,
  WalletCards,
} from "lucide-react";
import { balance, cents, sum, uid } from "../services/ledger.js";
import { reduced, tick } from "../motion.js";
import { cardColor, palette } from "./cardColor.js";
import PeelFilm from "./PeelFilm";
import { Rows } from "./Entries";
import { Lens } from "./Lens";
import "./wallet.css";

async function compressCover(file) {
  if (!file.type.startsWith("image/")) throw Error("请选择图片");
  const image = await createImageBitmap(file).catch(() => {
    throw Error("无法读取图片，请更换封面");
  });
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 960 / image.width, 600 / image.height);
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    image.close();
  }
}

function Cover({ src }) {
  return typeof src === "string" &&
    src.startsWith("data:image/jpeg;base64,") ? (
    <img className="wallet-cover" src={src} alt="" draggable={false} />
  ) : null;
}

function BalanceEditor({ ctx, account }) {
  const current = balance(account, ctx.rows);
  const [value, setValue] = useState(() => (current / 100).toFixed(2));

  async function save() {
    const target = cents(value);
    await ctx.save(({ accounts, transactions }) => {
      const latest = accounts.find((item) => item.id === account.id);
      if (!latest || balance(latest, transactions) !== current)
        throw Error("账户余额已变动，请重新打开核对");
      const opening = latest.opening + target - current;
      if (!Number.isSafeInteger(opening)) throw Error("金额超出范围");
      return [["accounts", { ...latest, opening }]];
    });
    ctx.close();
  }

  return (
    <div className="stack">
      <strong>{account.name}</strong>
      <label>
        {account.debt ? "调整后净值（欠款填负数）" : "调整后余额"}
        <input
          inputMode="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <small>差额计入期初余额，保留原有流水。</small>
      <button className="primary" onClick={() => ctx.run(save)}>
        确认调整
      </button>
    </div>
  );
}

export function AccountEditor({ ctx, account, adjust }) {
  if (adjust) return <BalanceEditor ctx={ctx} account={account} />;
  return <AccountForm ctx={ctx} account={account} />;
}

function AccountForm({ ctx, account }) {
  const [name, setName] = useState(account?.name || "");
  const [debt, setDebt] = useState(account?.debt || false);
  const [value, setValue] = useState(
    String(((account?.opening || 0) * (debt ? -1 : 1)) / 100),
  );
  const accounts = ctx.data.accounts;
  const index = account
    ? accounts.findIndex((a) => a.id === account.id)
    : accounts.length;
  const [color, setColor] = useState(() =>
    cardColor(account, Math.max(0, index)),
  );
  const [cover, setCover] = useState(account?.cover || "");
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);

  function chooseCover(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    ctx.run(async () => {
      setBusy(true);
      try {
        setCover(await compressCover(file));
      } finally {
        setBusy(false);
      }
    });
  }

  async function save() {
    const opening = cents(value);
    if (!name.trim() || (!account && opening < 0))
      throw Error("检查账户名称与金额");
    await ctx.save([
      [
        "accounts",
        {
          ...account,
          id: account?.id || uid(),
          name: name.trim(),
          opening: opening * (debt ? -1 : 1),
          debt,
          color,
          cover,
        },
      ],
    ]);
    ctx.close();
  }

  return (
    <div className="stack">
      <input
        placeholder="账户名称"
        maxLength={32}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="segments">
        <button
          disabled={!!account}
          aria-pressed={!debt}
          onClick={() => setDebt(false)}
        >
          资产
        </button>
        <button
          disabled={!!account}
          aria-pressed={debt}
          onClick={() => setDebt(true)}
        >
          负债
        </button>
      </div>
      <label>
        {debt ? "期初欠款" : "期初余额"}
        <input
          inputMode={account ? "text" : "decimal"}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <div
        className="wallet-surface wallet-preview"
        style={{ "--card-color": color }}
      >
        <Cover src={cover} />
        <CreditCard />
        <strong className="grow truncate">{name || "账户名称"}</strong>
        <input
          hidden
          ref={picker}
          type="file"
          aria-label="本地封面"
          accept="image/*"
          onChange={chooseCover}
        />
        <button
          title="选择封面"
          disabled={busy}
          onClick={() => picker.current.click()}
        >
          <ImagePlus />
        </button>
        {cover && (
          <button title="移除封面" disabled={busy} onClick={() => setCover("")}>
            <Trash2 />
          </button>
        )}
      </div>
      <div className="wallet-swatches">
        {palette.map((swatch, i) => (
          <button
            key={swatch}
            aria-label={["蓝色", "青色", "玫红", "紫色", "橙色", "石墨色"][i]}
            aria-pressed={color === swatch}
            onClick={() => setColor(swatch)}
          >
            <span style={{ background: swatch }}>
              {color === swatch && <Check size={18} />}
            </span>
          </button>
        ))}
        <input
          type="color"
          aria-label="自定义卡片颜色"
          value={color}
          onChange={(event) => setColor(event.target.value)}
        />
      </div>
      <button className="primary" disabled={busy} onClick={() => ctx.run(save)}>
        保存账户
      </button>
    </div>
  );
}

function Card({ ctx, account, index, activeIndex, rows, onSelect }) {
  const Icon = account.debt ? CreditCard : WalletCards;
  const expanded = index === activeIndex;
  const tucked = activeIndex >= 0 && !expanded;
  const rank = index > activeIndex ? index - 1 : index;
  const depth = ctx.data.accounts.length - 2 - rank;
  const offset = tucked
    ? "calc(var(--card-height) + 22px + " + rank + " * var(--lip))"
    : (expanded ? 0 : index * 68) + "px";

  return (
    <article
      className={"wallet-card wallet-surface" + (expanded ? " expanded" : "")}
      style={{
        "--card-color": cardColor(account, index),
        "--offset": offset,
        "--scale": tucked ? 0.96 - Math.min(depth, 6) * 0.022 : 1,
        zIndex: expanded ? ctx.data.accounts.length : index,
      }}
    >
      <Cover src={account.cover} />
      <button
        className="wallet-title"
        aria-expanded={expanded}
        onClick={onSelect}
      >
        <Icon size={22} />
        <strong className="grow truncate">{account.name}</strong>
        <span>{account.debt ? "负债" : "资产"}</span>
        <ChevronDown size={17} />
      </button>
      {expanded ? (
        <PeelFilm
          key={String(ctx.hidden)}
          ctx={ctx}
          account={account}
          rows={rows}
        />
      ) : (
        <span className="wallet-card-mask" aria-hidden="true">
          •••• &nbsp; ••••
        </span>
      )}
    </article>
  );
}

export function Wallet({ ctx }) {
  const { accounts } = ctx.data;
  const [active, setActive] = useState(null);
  const activeIndex = accounts.findIndex((account) => account.id === active);
  const selected = accounts[activeIndex];
  const rows = selected
    ? ctx.rows.filter(
        (t) => !t.pending && (t.account === active || t.to === active),
      )
    : [];
  const deck = useRef(null);

  function select(id) {
    tick();
    setActive(active === id ? null : id);
    if (deck.current.getBoundingClientRect().top < 64)
      deck.current.scrollIntoView({
        block: "start",
        behavior: reduced() ? "instant" : "smooth",
      });
  }

  return (
    <>
      <div className="assets">
        <small>净资产</small>
        <h1>
          ¥{" "}
          {ctx.hidden
            ? "••••"
            : ctx.fmt(sum(accounts, (a) => balance(a, ctx.rows)))}
        </h1>
        <button title="添加账户" onClick={() => ctx.open("添加账户")}>
          <Plus />
        </button>
      </div>
      {accounts.length ? (
        <div
          ref={deck}
          className={"wallet-deck" + (selected ? " has-selection" : "")}
          style={{
            "--steps": accounts.length - 1,
            "--layers": Math.max(0, accounts.length - 2),
            "--stack-height": accounts.length > 1 ? "90px" : "0px",
          }}
        >
          {accounts.map((account, index) => (
            <Card
              key={account.id}
              ctx={ctx}
              account={account}
              index={index}
              activeIndex={activeIndex}
              rows={rows}
              onSelect={() => select(account.id)}
            />
          ))}
        </div>
      ) : (
        <button className="primary" onClick={() => ctx.open("添加账户")}>
          添加首个账户
        </button>
      )}
      {selected && (
        <div className="wallet-actions">
          <button onClick={() => ctx.edit({ account: active })}>
            <Plus size={20} />记一笔
          </button>
          <button onClick={() => ctx.edit({ type: "transfer", account: active })}>
            <ArrowRightLeft size={20} />转账
          </button>
          <button onClick={() => ctx.open("调余额", selected)}>
            <CircleDollarSign size={20} />调余额
          </button>
          <button onClick={() => ctx.open("编辑账户", selected)}>
            <Settings2 size={20} />编辑
          </button>
        </div>
      )}
      <Lens className="quick wallet-quick" id="walletLens">
        <div className="chips">
          {!selected && (
            <button onClick={() => ctx.edit({ type: "transfer" })}>转账</button>
          )}
          <button
            onClick={() =>
              ctx.edit({ type: "repay", to: selected?.debt ? active : "" })
            }
          >
            还款
          </button>
          <button onClick={() => ctx.open("周期账单")}>周期账单</button>
        </div>
      </Lens>
      {selected && rows.length > 0 && (
        <div className="wallet-rows">
          <strong>{selected.name} · 流水</strong>
          <Rows key={active} ctx={ctx} items={rows} />
        </div>
      )}
      <button onClick={() => ctx.open("全部流水", { account: "none" })}>
        未分配账户 · {ctx.rows.filter((t) => !t.account && !t.pending).length}{" "}
        笔
      </button>
    </>
  );
}
