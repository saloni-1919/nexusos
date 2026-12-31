import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3 } from "lucide-react";
import type { DashboardWidget, DataRow } from "@contracts/bi";
import { aggregateRows } from "@/lib/bi";

const SERIES_COLORS = ["#0064E6", "#00AAFF", "#373737", "#4CAF50", "#FFC107", "#9A9AAB", "#7C7262", "#00A89D"];

export default function ChartWidget({ widget, rows }: { widget: DashboardWidget; rows: DataRow[] }) {
  const data = aggregateRows(
    widget.type === "metric" ? rows.map((row) => ({ ...row, __total: "Total" })) : rows,
    widget.type === "metric" ? "__total" : widget.dimension,
    widget.measure,
    widget.aggregation,
  );

  if (rows.length === 0) {
    return <div className="h-full min-h-32 flex flex-col items-center justify-center text-center text-slate-500 px-4">
      <BarChart3 className="w-7 h-7 mb-2 text-slate-400" aria-hidden="true" />
      <p className="text-sm font-medium text-slate-700">No matching records</p>
      <p className="text-xs mt-1">Adjust the filter or connect operational data.</p>
    </div>;
  }

  if (widget.type === "metric") {
    const value = data[0]?.value ?? 0;
    return <div className="h-full flex flex-col justify-center px-5 pb-4">
      <p className="text-3xl lg:text-4xl font-semibold tracking-tight text-slate-900 tabular-nums">
        {new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)}
      </p>
      <p className="text-xs text-slate-500 mt-2 capitalize">{widget.aggregation} of {widget.measure.replace(/([A-Z])/g, " $1")}</p>
      <div className="h-1 mt-5 rounded-full overflow-hidden bg-slate-100"><div className="h-full w-2/3" style={{ backgroundColor: widget.color }} /></div>
    </div>;
  }

  if (widget.type === "table") {
    const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row)))).slice(0, 5);
    return <div className="h-full overflow-auto px-4 pb-3">
      <table className="w-full text-xs border-collapse" aria-label={`${widget.title} data`}>
        <thead className="sticky top-0 bg-white"><tr>{columns.map((column) => <th key={column} className="text-left font-medium text-slate-500 py-2 border-b border-slate-200">{column}</th>)}</tr></thead>
        <tbody>{rows.slice(0, 12).map((row, index) => <tr key={index}>{columns.map((column) => <td key={column} className="py-2 border-b border-slate-100 text-slate-700 tabular-nums">{String(row[column] ?? "—")}</td>)}</tr>)}</tbody>
      </table>
    </div>;
  }

  const axis = <><CartesianGrid stroke="#E2E8F0" strokeDasharray="2 4" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748B" }} tickLine={false} axisLine={false} interval="preserveStartEnd" /><YAxis tick={{ fontSize: 10, fill: "#64748B" }} tickLine={false} axisLine={false} width={44} /><Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E2E8F0" }} /></>;
  return <div className="h-full min-h-36 px-2 pb-2">
    <ResponsiveContainer width="100%" height="100%">
      {widget.type === "bar" ? <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>{axis}<Bar dataKey="value" fill={widget.color} radius={[4, 4, 0, 0]} maxBarSize={42} /></BarChart>
        : widget.type === "line" ? <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>{axis}<Line type="monotone" dataKey="value" stroke={widget.color} strokeWidth={2.5} dot={{ r: 3, fill: widget.color }} activeDot={{ r: 5 }} /></LineChart>
          : widget.type === "area" ? <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>{axis}<Area type="monotone" dataKey="value" stroke={widget.color} fill={widget.color} fillOpacity={0.16} strokeWidth={2.5} /></AreaChart>
            : <PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius="48%" outerRadius="78%" paddingAngle={2} stroke="none">{data.map((entry, index) => <Cell key={entry.name} fill={SERIES_COLORS[index % SERIES_COLORS.length]} />)}</Pie><Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E2E8F0" }} /></PieChart>}
    </ResponsiveContainer>
  </div>;
}
