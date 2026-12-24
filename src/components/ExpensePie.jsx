import { useState } from "react";
import { PieChart, Pie } from "recharts";
import { CategoryImage } from "./CategoryImage";

export default function ExpensePie({ data, fmt, openCategory }) {
  const [selected, select] = useState(null);
  const active = data.find((d) => d.id === selected);
  const total = data.reduce((sum, d) => sum + d.value, 0);
  if (!total) return <small className="py-4">本期没有正净支出</small>;
  return (
    <div className="relative mx-auto my-2" style={{ width: 236, height: 236 }}>
      <PieChart width={236} height={236} accessibilityLayer={false}>
        <Pie
          data={data.map((d) => ({
            ...d,
            fill: d.color,
            opacity: active && active !== d ? 0.45 : 1,
          }))}
          dataKey="value"
          nameKey="name"
          startAngle={90}
          endAngle={-270}
          outerRadius={110}
          innerRadius={76}
          paddingAngle={data.length > 1 ? Math.min(2, 45 / data.length) : 0}
          stroke="none"
          cornerRadius={3}
          isAnimationActive={false}
          onClick={(_, index) =>
            select(data[index].id === selected ? null : data[index].id)
          }
        />
      </PieChart>
      <button
        className="absolute inset-0 m-auto flex-col rounded-full"
        style={{ width: 140, height: 140, gap: 2 }}
        onClick={() => (active ? openCategory(active.id) : select(data[0].id))}
      >
        {active && <CategoryImage category={active.category} size={30} />}
        <small className="truncate max-w-full">
          {active?.name || "分类支出合计"}
        </small>
        <strong
          style={{
            fontSize: fmt(active?.value ?? total).length > 12 ? 13 : 16,
          }}
        >
          {fmt(active?.value ?? total)}
        </strong>
        {active && <small>{((active.value / total) * 100).toFixed(1)}%</small>}
      </button>
    </div>
  );
}
