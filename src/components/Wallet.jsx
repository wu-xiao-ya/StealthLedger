import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  CreditCard,
  Eye,
  EyeOff,
  ImagePlus,
  Plus,
  Settings2,
  Trash2,
  WalletCards,
} from "lucide-react";
import { balance, cents, sum, uid } from "../services/ledger.js";
import { Rows } from "./Entries";
import { Lens } from "./Lens";
import "./wallet.css";

const palette = [
  "#2264cb",
  "#008573",
  "#a84463",
  "#664abc",
  "#ba561b",
  "#334458",
];

function cardColor(account, index) {
  return /^#[0-9a-f]{6}$/i.test(account?.color)
    ? account.color
    : palette[index % palette.length];
}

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

export function AccountEditor({ ctx, account }) {
  const [name, setName] = useState(account?.name || "");
  const [debt, setDebt] = useState(account?.debt || false);
  const [value, setValue] = useState(
    String(Math.abs(account?.opening || 0) / 100),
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
    if (!name.trim() || opening < 0) throw Error("检查账户名称与金额");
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
          inputMode="decimal"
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

function BalanceFilm({ ctx, account, rows }) {
  const [progress, setProgress] = useState(0);
  const pointer = useRef(null);
  const dragged = useRef(false);
  const timer = useRef(null);

  function hide() {
    clearTimeout(timer.current);
    pointer.current = null;
    dragged.current = true;
    setProgress(0);
  }

  useEffect(() => {
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", hide);
    window.addEventListener("pagehide", hide);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("pagehide", hide);
    };
  }, []);

  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    dragged.current = false;
    pointer.current = { id: event.pointerId, x: event.clientX };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const origin = pointer.current;
    if (origin?.id !== event.pointerId) return;
    const distance = origin.x - event.clientX;
    if (!dragged.current && Math.abs(distance) < 5) return;
    dragged.current = true;
    clearTimeout(timer.current);
    setProgress(
      Math.min(
        1,
        Math.max(0, distance / (event.currentTarget.clientWidth * 0.78)),
      ),
    );
  }

  function tap(event) {
    if (event.detail && dragged.current) return;
    if (progress) return hide();
    setProgress(1);
    timer.current = setTimeout(hide, 5000);
  }

  const shown = !ctx.hidden && progress > 0;
  const amount = shown ? "¥ " + ctx.fmt(balance(account, rows)) : "";
  const curl = Math.sin(progress * Math.PI) * 104;
  return (
    <button
      className="wallet-film"
      disabled={ctx.hidden}
      aria-label={
        progress === 1 && shown ? amount + "，隐藏余额" : "临时显示余额"
      }
      style={{
        "--edge": 100 - progress * 100 + "%",
        "--curl": curl + "px",
        "--skew": -Math.atan(curl / 154) + "rad",
      }}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={(event) => {
        if (pointer.current?.id !== event.pointerId) return;
        pointer.current = null;
        if (dragged.current) hide();
      }}
      onPointerCancel={hide}
      onLostPointerCapture={() => {
        if (pointer.current) hide();
      }}
      onBlur={hide}
      onClick={tap}
    >
      {shown && (
        <span className="wallet-amount" aria-hidden="true">
          {amount}
        </span>
      )}
      <span aria-hidden="true" className="wallet-mask">
        •••• &nbsp; •••• <Eye size={19} />
      </span>
      {shown && progress < 1 && (
        <span className="wallet-fold" aria-hidden="true" />
      )}
      {shown && progress === 1 && <EyeOff size={19} />}
    </button>
  );
}

function Card({ ctx, account, index, expanded, toggle, rows }) {
  const start = useRef(null);
  const swiped = useRef(false);
  const Icon = account.debt ? CreditCard : WalletCards;
  return (
    <article className={"wallet-card" + (expanded ? " expanded" : "")}>
      <div
        className="wallet-surface"
        style={{ "--card-color": cardColor(account, index) }}
      >
        <Cover src={account.cover} />
        <div className="wallet-heading flex items-center">
          <button
            className="wallet-title grow"
            aria-expanded={expanded}
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              swiped.current = false;
              start.current = event.clientY;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={(event) => {
              if (start.current === null || !event.isPrimary) return;
              swiped.current = Math.abs(event.clientY - start.current) > 24;
              start.current = null;
              if (swiped.current) toggle();
            }}
            onPointerCancel={() => {
              start.current = null;
            }}
            onClick={(event) => {
              if (!event.detail || !swiped.current) toggle();
            }}
          >
            <Icon size={22} />
            <strong className="grow truncate">{account.name}</strong>
            <ChevronDown size={18} />
          </button>
          <button
            title="编辑账户"
            onClick={() => ctx.open("编辑账户", account)}
          >
            <Settings2 size={19} />
          </button>
        </div>
        {expanded && (
          <div className="wallet-details">
            <small>{account.debt ? "负债账户 · 账户净值" : "可用余额"}</small>
            <BalanceFilm
              key={String(ctx.hidden)}
              ctx={ctx}
              account={account}
              rows={rows}
            />
          </div>
        )}
      </div>
    </article>
  );
}

export function Wallet({ ctx }) {
  const { accounts } = ctx.data;
  const [selection, setActive] = useState();
  const active = selection === undefined ? accounts[0]?.id : selection;
  const selected = accounts.find((account) => account.id === active);
  const rows = selected
    ? ctx.rows.filter(
        (t) => !t.pending && (t.account === active || t.to === active),
      )
    : [];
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
      <Lens className="quick" id="walletLens">
        <div className="chips">
          <button onClick={() => ctx.edit({ type: "transfer" })}>转账</button>
          <button onClick={() => ctx.edit({ type: "repay" })}>还款</button>
          <button onClick={() => ctx.open("周期账单")}>周期账单</button>
        </div>
      </Lens>
      <div className="wallet-deck">
        {accounts.map((account, index) => (
          <Card
            key={account.id}
            ctx={ctx}
            account={account}
            index={index}
            rows={rows}
            expanded={active === account.id}
            toggle={() => setActive(active === account.id ? null : account.id)}
          />
        ))}
      </div>
      {selected && rows.length > 0 && (
        <div className="wallet-rows">
          <strong>{selected.name} · 流水</strong>
          <Rows key={active} ctx={ctx} items={rows} />
        </div>
      )}
      {!accounts.length && (
        <button className="primary" onClick={() => ctx.open("添加账户")}>
          添加首个账户
        </button>
      )}
      <button onClick={() => ctx.open("全部流水", { account: "none" })}>
        未分配账户 · {ctx.rows.filter((t) => !t.account && !t.pending).length}{" "}
        笔
      </button>
    </>
  );
}
