import { useStore } from "@/store";
import { cn } from "@/lib/utils";
import {
  Users,
  MapPin,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  Legend,
  Cell,
} from "recharts";

function formatMinutes(val: number | null) {
  if (val === null || val === undefined) return "-";
  if (val < 60) return `${Math.round(val)} 分钟`;
  const h = Math.floor(val / 60);
  const m = Math.round(val % 60);
  return m > 0 ? `${h}h${m}m` : `${h} 小时`;
}

function rateBar(rate: number | null, inverse = false) {
  if (rate === null || rate === undefined)
    return <span className="text-slate-400">-</span>;
  const pct = Math.min(100, Math.max(0, rate));
  const color = inverse
    ? pct > 50
      ? "bg-red-500"
      : pct > 20
        ? "bg-amber-500"
        : "bg-emerald-500"
    : pct >= 80
      ? "bg-emerald-500"
      : pct >= 50
        ? "bg-amber-500"
        : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
        <div
          className={cn("h-full rounded-full", color)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs font-medium text-slate-600">
        {rate.toFixed(1)}%
      </span>
    </div>
  );
}

export default function DisposalStats() {
  const disposalByAssignee = useStore((s) => s.disposalByAssignee);
  const disposalByPoint = useStore((s) => s.disposalByPoint);
  const disposalTrend = useStore((s) => s.disposalTrend);

  const assigneeChartData = disposalByAssignee.map((item) => ({
    name: item.assignee,
    完成数: item.completed_orders,
    超时数: item.overdue_orders,
    升级数: item.escalated_orders,
  }));

  const pointChartData = disposalByPoint.map((item) => ({
    name: item.point_name,
    工单数: item.total_orders,
    完成数: item.completed_orders,
    超时数: item.overdue_orders,
  }));

  const trendChartData = disposalTrend.map((item) => ({
    date: item.date,
    平均响应: item.avg_response_minutes,
    平均完成: item.avg_completion_minutes,
    完成率: item.completion_rate,
    超时率: item.overdue_rate,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-800">
          <Users className="h-5 w-5 text-emerald-600" />
          按责任人处置时效
        </h3>
        {disposalByAssignee.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white py-12 text-center text-sm text-slate-400">
            暂无责任人统计数据
          </div>
        ) : (
          <>
            <div className="mb-4 overflow-hidden rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">责任人</th>
                    <th className="px-4 py-3 text-center font-medium">
                      工单总数
                    </th>
                    <th className="px-4 py-3 text-center font-medium">
                      已完成
                    </th>
                    <th className="px-4 py-3 text-center font-medium">超时</th>
                    <th className="px-4 py-3 text-center font-medium">升级</th>
                    <th className="px-4 py-3 text-left font-medium">
                      平均响应
                    </th>
                    <th className="px-4 py-3 text-left font-medium">
                      平均完成
                    </th>
                    <th className="px-4 py-3 text-left font-medium">完成率</th>
                    <th className="px-4 py-3 text-left font-medium">超时率</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {disposalByAssignee
                    .sort((a, b) => {
                      const aVal = a.avg_completion_minutes ?? 99999;
                      const bVal = b.avg_completion_minutes ?? 99999;
                      return aVal - bVal;
                    })
                    .map((item, idx) => (
                      <tr
                        key={item.assignee}
                        className={cn(idx === 0 && "bg-emerald-50/50")}
                      >
                        <td className="px-4 py-3 font-medium text-slate-800">
                          <div className="flex items-center gap-1">
                            {idx === 0 && (
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">
                                1
                              </span>
                            )}
                            {item.assignee}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center text-slate-700">
                          {item.total_orders}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-emerald-700">
                            {item.completed_orders}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={cn(
                              item.overdue_orders > 0 &&
                                "font-medium text-red-600",
                            )}
                          >
                            {item.overdue_orders}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={cn(
                              item.escalated_orders > 0 &&
                                "font-medium text-orange-600",
                            )}
                          >
                            {item.escalated_orders}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {formatMinutes(item.avg_response_minutes)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {formatMinutes(item.avg_completion_minutes)}
                        </td>
                        <td className="px-4 py-3">
                          {rateBar(item.completion_rate)}
                        </td>
                        <td className="px-4 py-3">
                          {rateBar(item.overdue_rate, true)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {assigneeChartData.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="mb-2 text-sm font-medium text-slate-700">
                  责任人工单分布
                </div>
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={assigneeChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="完成数"
                      fill="#10b981"
                      radius={[2, 2, 0, 0]}
                    />
                    <Bar
                      dataKey="超时数"
                      fill="#ef4444"
                      radius={[2, 2, 0, 0]}
                    />
                    <Bar
                      dataKey="升级数"
                      fill="#f97316"
                      radius={[2, 2, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}
      </div>

      <div>
        <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-800">
          <MapPin className="h-5 w-5 text-blue-600" />
          按监测点位处置时效
        </h3>
        {disposalByPoint.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white py-12 text-center text-sm text-slate-400">
            暂无点位统计数据
          </div>
        ) : (
          <>
            <div className="mb-4 overflow-hidden rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">点位</th>
                    <th className="px-4 py-3 text-center font-medium">
                      告警数
                    </th>
                    <th className="px-4 py-3 text-center font-medium">
                      工单数
                    </th>
                    <th className="px-4 py-3 text-center font-medium">
                      已完成
                    </th>
                    <th className="px-4 py-3 text-center font-medium">超时</th>
                    <th className="px-4 py-3 text-left font-medium">
                      平均完成
                    </th>
                    <th className="px-4 py-3 text-left font-medium">超时率</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {disposalByPoint.map((item) => (
                    <tr key={item.point_id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">
                          {item.point_name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {item.point_code}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center text-slate-700">
                        {item.total_alerts}
                      </td>
                      <td className="px-4 py-3 text-center text-slate-700">
                        {item.total_orders}
                      </td>
                      <td className="px-4 py-3 text-center text-emerald-700">
                        {item.completed_orders}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={cn(
                            item.overdue_orders > 0 &&
                              "font-medium text-red-600",
                          )}
                        >
                          {item.overdue_orders}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatMinutes(item.avg_completion_minutes)}
                      </td>
                      <td className="px-4 py-3">
                        {rateBar(item.overdue_rate, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pointChartData.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="mb-2 text-sm font-medium text-slate-700">
                  点位工单分布
                </div>
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={pointChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="完成数"
                      fill="#10b981"
                      radius={[2, 2, 0, 0]}
                    />
                    <Bar
                      dataKey="超时数"
                      fill="#ef4444"
                      radius={[2, 2, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}
      </div>

      <div>
        <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-800">
          <TrendingUp className="h-5 w-5 text-purple-600" />
          处置时效趋势（近14天）
        </h3>
        {disposalTrend.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white py-12 text-center text-sm text-slate-400">
            暂无趋势数据
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-2 text-sm font-medium text-slate-700">
                响应 & 完成时效（分钟）
              </div>
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={trendChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="平均响应"
                    stroke="#6366f1"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="平均完成"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-2 text-sm font-medium text-slate-700">
                完成率 & 超时率（%）
              </div>
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={trendChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="完成率"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="超时率"
                    stroke="#ef4444"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
