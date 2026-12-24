import { CategoryGlyph } from "./CategoryGlyph";
import { CategoryImage } from "./CategoryImage";
import { ImagePlus } from "lucide-react";
import { useState, useRef } from "react";
import { Plus, Pencil, Trash2, X, Check } from "lucide-react";

const ICON_OPTIONS = [
  ["UtensilsCrossed", "餐饮"],
  ["Car", "交通"],
  ["ShoppingBag", "购物"],
  ["Gamepad2", "娱乐"],
  ["Home", "住房"],
  ["Zap", "水电"],
  ["HeartPulse", "医疗"],
  ["BookOpen", "教育"],
  ["Phone", "通讯"],
  ["MoreHorizontal", "其他"],
  ["Briefcase", "工资"],
  ["TrendingUp", "投资"],
  ["PlusCircle", "收入"],
  ["Coffee", "咖啡"],
  ["CupSoda", "饮料"],
  ["Beef", "生鲜"],
  ["IceCream", "甜品"],
  ["Bus", "公交"],
  ["TrainFront", "地铁"],
  ["Plane", "机票"],
  ["Fuel", "加油"],
  ["Bike", "骑行"],
  ["Film", "电影"],
  ["Music", "音乐"],
  ["Cloud", "云服务"],
  ["Monitor", "电脑"],
  ["Shirt", "服饰"],
  ["Gift", "礼物"],
  ["Hotel", "酒店"],
  ["Dumbbell", "健身"],
  ["Pill", "药品"],
  ["Scissors", "理发"],
  ["Package", "快递"],
  ["Camera", "摄影"],
  ["Palette", "美术"],
  ["Ticket", "门票"],
  ["GraduationCap", "学费"],
  ["CreditCard", "信用卡"],
  ["Coins", "奖金"],
  ["Repeat", "订阅"],
].map(([id, label]) => ({ id, label }));

const COLOR_OPTIONS = [
  "#f97316",
  "#3b82f6",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#eab308",
  "#ef4444",
  "#6366f1",
  "#22c55e",
  "#64748b",
  "#06b6d4",
  "#f43f5e",
  "#84cc16",
  "#a855f7",
];

export default function CategoryManager({
  categories,
  transactions,
  onAdd,
  onUpdate,
  onDelete,
}) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState("");
  const [type, setType] = useState("expense");
  const [icon, setIcon] = useState("MoreHorizontal");
  const [color, setColor] = useState("#64748b");

  const [query, filter] = useState("");
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef(null);
  const revision = useRef(0);

  function chooseImage(value) {
    revision.current++;
    setImage(value || "");
    setBusy(false);
    setError("");
  }

  async function loadImage(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const token = ++revision.current;
    setBusy(true);
    setError("");
    const url = URL.createObjectURL(file);
    try {
      if (file.size > 20 * 1024 * 1024) throw Error("请选择 20 MB 以内的图片");
      if (!/^image\/(png|jpeg|webp)$/i.test(file.type))
        throw Error("请选择 PNG、JPG 或 WebP 图片");
      const img = new Image();
      img.src = url;
      await img.decode();
      if (token !== revision.current) return;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 160;
      const scale = 160 / Math.max(img.naturalWidth, img.naturalHeight);
      const w = img.naturalWidth * scale,
        h = img.naturalHeight * scale;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, (160 - w) / 2, (160 - h) / 2, w, h);
      setImage(canvas.toDataURL("image/png"));
    } catch (e) {
      if (token === revision.current)
        setError(
          e.message.startsWith("请选择")
            ? e.message
            : "无法读取图片，请重新选择",
        );
    } finally {
      URL.revokeObjectURL(url);
      if (token === revision.current) setBusy(false);
    }
  }

  // Count transactions per category
  const txCounts = {};
  if (transactions) {
    transactions.forEach((t) => {
      txCounts[t.category] = (txCounts[t.category] || 0) + 1;
    });
  }

  const expenseCats = categories.filter((c) => c.type === "expense");
  const incomeCats = categories.filter((c) => c.type === "income");

  const resetForm = () => {
    chooseImage("");
    filter("");
    setName("");
    setType("expense");
    setIcon("MoreHorizontal");
    setColor("#64748b");
    setEditingId(null);
    setShowForm(false);
  };

  const handleSubmit = () => {
    if (!name.trim()) return;
    const cat = {
      id: editingId || `${type}_${Date.now()}`,
      name: name.trim(),
      type,
      icon,
      image,
      color,
    };
    const save = editingId ? onUpdate : onAdd;
    save(cat, resetForm);
  };

  const startEdit = (cat) => {
    chooseImage(cat.image);
    filter("");
    setName(cat.name);
    setType(cat.type);
    setIcon(cat.icon);
    setColor(cat.color);
    setEditingId(cat.id);
    setShowForm(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-sm font-semibold text-[var(--ink)]">管理分类</h3>
        <button
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 primary text-sm"
        >
          <Plus className="w-3.5 h-3.5" /> 添加分类
        </button>
      </div>

      {/* 添加/编辑表单 */}
      {showForm && (
        <div className="py-2  space-y-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="分类名称"
              className="flex-1 px-3 py-2 bg-[var(--field)]  rounded-lg text-sm"
              autoFocus
            />
            <select
              style={{ width: 94 }}
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="px-3 py-2 bg-[var(--field)]  rounded-lg text-sm"
            >
              <option value="expense">支出</option>
              <option value="income">收入</option>
            </select>
          </div>

          <div>
            <label className="text-xs text-[var(--sub)] mb-1.5 block">
              图标
            </label>
            <input
              type="search"
              placeholder="搜索图标"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
            <div className="icon-library">
              <input
                hidden
                type="file"
                ref={picker}
                accept="image/jpeg,image/png,image/webp"
                onChange={loadImage}
              />
              <button
                title="选择本地图片"
                onClick={() => picker.current.click()}
                className="w-11 rounded-lg text-[var(--accent)] bg-[var(--light)]"
              >
                <CategoryImage category={{ image }}>
                  <ImagePlus size={21} />
                </CategoryImage>
              </button>
              {ICON_OPTIONS.filter(
                (i) =>
                  i.label.includes(query.trim()) ||
                  i.id.toLowerCase().includes(query.trim().toLowerCase()),
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => {
                    chooseImage("");
                    setIcon(opt.id);
                  }}
                  className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center
                    ${!image && icon === opt.id ? "bg-[var(--light)] ring-1 ring-[var(--accent)]" : "bg-[var(--field)] hover:bg-[var(--field)]"}`}
                  title={opt.label}
                >
                  <CategoryGlyph category={{ icon: opt.id }} />
                </button>
              ))}
            </div>
            {busy && <small>正在读取图片…</small>}
            {image && (
              <button className="danger" onClick={() => chooseImage("")}>
                移除图片
              </button>
            )}
            {error && (
              <small role="alert" className="danger">
                {error}
              </small>
            )}
          </div>

          <div>
            <label className="text-xs text-[var(--sub)] mb-1.5 block">
              颜色
            </label>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full border-2 transition-all
                    ${color === c ? "border-[var(--ink)] scale-110" : "border-transparent"}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              disabled={busy || !name.trim()}
              onClick={handleSubmit}
              className="flex-1 py-2 primary flex items-center justify-center gap-1"
            >
              <Check className="w-4 h-4" /> {editingId ? "保存" : "添加"}
            </button>
            <button
              onClick={resetForm}
              className="px-4 py-2 bg-[var(--field)] text-[var(--sub)] text-sm rounded-lg hover:bg-[var(--field)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 支出分类 */}
      <div className="py-2">
        <h4 className="text-xs font-medium text-[var(--sub)] mb-3">支出分类</h4>
        <div className="space-y-2">
          {expenseCats.map((cat) => (
            <CategoryRow
              key={cat.id}
              cat={cat}
              count={txCounts[cat.id] || 0}
              onEdit={startEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      </div>

      {/* 收入分类 */}
      <div className="py-2">
        <h4 className="text-xs font-medium text-[var(--sub)] mb-3">收入分类</h4>
        <div className="space-y-2">
          {incomeCats.map((cat) => (
            <CategoryRow
              key={cat.id}
              cat={cat}
              count={txCounts[cat.id] || 0}
              onEdit={startEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function CategoryRow({ cat, count, onEdit, onDelete }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center text-lg"
        style={{ backgroundColor: cat.color + "18" }}
      >
        <CategoryGlyph category={cat} size={26} />
      </div>
      <span className="flex-1 text-sm text-[var(--ink)] font-medium">
        {cat.name}
        {count > 0 && (
          <span className="ml-2 text-xs text-[var(--sub)]">({count} 笔)</span>
        )}
      </span>
      <button
        title={"编辑" + cat.name}
        onClick={() => onEdit(cat)}
        className="p-1.5 rounded-lg hover:bg-[var(--field)] text-[var(--sub)] hover:text-[var(--accent)]"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => onDelete(cat.id)}
        className="p-1.5 rounded-lg hover:bg-red-50 text-[var(--sub)] hover:text-red-500"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
