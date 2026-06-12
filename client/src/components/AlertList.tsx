import { useState, useEffect } from "react";
import { useStore } from "@/store";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  UserPlus,
  Clock,
  CheckCircle2,
  XCircle,
  Send,
  X,
  ArrowUpCircle,
  ExternalLink,
} from "lucide-react";

function severityColor(severity: string) {
  switch (severity) {
    case "critical":
      return "bg-red-100 text-red-700 border-red-200";
    case "warning":
      return "bg-amber-100 text-amber-700 border-amber-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

function severityLabel(severity: string) {
  switch (severity) {
    case "critical":
      return "严重";
    case "warning":
      return "预警";
    default:
      return "正常";
  }
}

function statusLabel(status: string) {
  switch (status) {
    case "open":
      return "待处理";
    case "claimed":
      return "已认领";
    case "handling":
      return "处理中";
    case "closed":
      return "已关闭";
    default:
      return status;
  }
}

function statusColor(status: string) {
  switch (status) {
    case "open":
      return "bg-blue-100 text-blue-700";
    case "claimed":
      return "bg-purple-100 text-purple-700";
    case "handling":
      return "bg-cyan-100 text-cyan-700";
    case "closed":
      return "bg-slate-100 text-slate-600";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function escalationBadge(level: number | null | undefined) {
  if (!level || level === 0) return null;
  const colors = ["", "bg-amber-500", "bg-orange-500", "bg-red-600"];
  const labels = ["", "L1", "L2", "L3"];
  const color = colors[Math.min(level, 3)] || "bg-red-700";
  const label = labels[Math.min(level, 3)] || `L${level}`;
  return (
    <span
      className={cn(
        "ml-1 inline-flex items-center rounded px-1 py-0.5 text-xs font-bold text-white",
        color,
      )}
    >
      <ArrowUpCircle className="mr-0.5 h-3 w-3" />
      {label}
    </span>
  );
}

function deadlineCountdown(
  deadline: string | null | undefined,
  status: string | null | undefined,
) {
  if (!deadline || status === "completed") return null;
  const diff = new Date(deadline).getTime() - Date.now();
  if (diff <= 0) {
    const overdueMins = Math.floor(Math.abs(diff) / 60000);
    const overdueHours = Math.floor(overdueMins / 60);
    if (overdueHours > 0)
      return (
        <span className="font-medium text-red-600">
          超时 {overdueHours}h{overdueMins % 60}m
        </span>
      );
    return (
      <span className="font-medium text-red-600">超时 {overdueMins}m</span>
    );
  }
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const urgent = diff < 3600000;
  return (
    <span
      className={cn(urgent ? "font-medium text-amber-600" : "text-slate-500")}
    >
      剩余 {hours}h{mins}m
    </span>
  );
}

interface DispatchModalProps {
  alertId: number;
  onClose: () => void;
  onSuccess: () => void;
}

function DispatchModal({ alertId, onClose, onSuccess }: DispatchModalProps) {
  const [assignee, setAssignee] = useState("");
  const [deadlineHours, setDeadlineHours] = useState(4);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const dispatchAlert = useStore((s) => s.dispatchAlert);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignee.trim()) return;
    setLoading(true);
    try {
      await dispatchAlert(alertId, {
        assignee: assignee.trim(),
        deadline_hours: Number(deadlineHours),
        note: note.trim() || undefined,
        created_by: "管理员",
      });
      onSuccess();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">派单处置</h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100">
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              责任人 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              placeholder="请输入责任人姓名，如：工程师张伟"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              处置时限（小时）
            </label>
            <select
              value={deadlineHours}
              onChange={(e) => setDeadlineHours(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            >
              <option value={1}>1 小时（紧急）</option>
              <option value={2}>2 小时</option>
              <option value={4}>4 小时（默认）</option>
              <option value={8}>8 小时</option>
              <option value={24}>24 小时</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              备注说明
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="可选，补充派单说明或处置要求"
              rows={3}
              className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={loading || !assignee.trim()}
              className="flex-1 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "提交中..." : "确认派单"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface AlertListProps {
  onNavigateToWorkOrders?: () => void;
}

export default function AlertList({ onNavigateToWorkOrders }: AlertListProps) {
  const alerts = useStore((s) => s.alerts);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [dispatchAlertId, setDispatchAlertId] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const filtered = alerts.filter((a) => {
    if (statusFilter !== "all" && a.status !== statusFilter) return false;
    if (severityFilter !== "all" && a.severity !== severityFilter) return false;
    return true;
  });

  const stats = {
    total: alerts.length,
    open: alerts.filter((a) => a.status === "open").length,
    handling: alerts.filter(
      (a) => a.status === "handling" || a.status === "claimed",
    ).length,
    closed: alerts.filter((a) => a.status === "closed").length,
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-sm text-slate-500">告警总数</div>
          <div className="mt-1 text-2xl font-bold text-slate-800">
            {stats.total}
          </div>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
          <div className="text-sm text-blue-600">待处理</div>
          <div className="mt-1 text-2xl font-bold text-blue-700">
            {stats.open}
          </div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <div className="text-sm text-amber-600">处理中</div>
          <div className="mt-1 text-2xl font-bold text-amber-700">
            {stats.handling}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="text-sm text-slate-500">已关闭</div>
          <div className="mt-1 text-2xl font-bold text-slate-600">
            {stats.closed}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-600">状态：</span>
          {[
            { v: "all", label: "全部" },
            { v: "open", label: "待处理" },
            { v: "claimed", label: "已认领" },
            { v: "handling", label: "处理中" },
            { v: "closed", label: "已关闭" },
          ].map((opt) => (
            <button
              key={opt.v}
              onClick={() => setStatusFilter(opt.v)}
              className={cn(
                "rounded-md px-3 py-1 text-sm",
                statusFilter === opt.v
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-600">级别：</span>
          {[
            { v: "all", label: "全部" },
            { v: "warning", label: "预警" },
            { v: "critical", label: "严重" },
          ].map((opt) => (
            <button
              key={opt.v}
              onClick={() => setSeverityFilter(opt.v)}
              className={cn(
                "rounded-md px-3 py-1 text-sm",
                severityFilter === opt.v
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 text-left font-medium">告警ID</th>
              <th className="px-4 py-3 text-left font-medium">监测点位</th>
              <th className="px-4 py-3 text-left font-medium">指标</th>
              <th className="px-4 py-3 text-left font-medium">级别</th>
              <th className="px-4 py-3 text-left font-medium">状态</th>
              <th className="px-4 py-3 text-left font-medium">首次触发</th>
              <th className="px-4 py-3 text-left font-medium">工单状态</th>
              <th className="px-4 py-3 text-left font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-12 text-center text-slate-400"
                >
                  暂无告警数据
                </td>
              </tr>
            )}
            {filtered.map((a) => (
              <tr key={a.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-slate-700">#{a.id}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-800">
                    {a.point_name}
                  </div>
                  <div className="text-xs text-slate-500">{a.point_code}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-800">
                    {a.metric_name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {a.min_value?.toFixed(2)} ~ {a.max_value?.toFixed(2)}{" "}
                    {a.unit || ""}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
                      severityColor(a.severity),
                    )}
                  >
                    <AlertTriangle className="h-3 w-3" />
                    {severityLabel(a.severity)}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                      statusColor(a.status),
                    )}
                  >
                    {a.status === "closed" ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : a.status === "open" ? (
                      <Clock className="h-3 w-3" />
                    ) : (
                      <UserPlus className="h-3 w-3" />
                    )}
                    {statusLabel(a.status)}
                  </span>
                  {a.claimed_by && (
                    <div className="mt-1 text-xs text-slate-500">
                      认领人：{a.claimed_by}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-600">
                  <div>{a.first_breach_at?.replace("T", " ")}</div>
                  <div className="text-xs text-slate-400">
                    触发 {a.breach_count} 次
                  </div>
                </td>
                <td className="px-4 py-3">
                  {a.work_order_id ? (
                    <div>
                      <button
                        onClick={() => onNavigateToWorkOrders?.()}
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors hover:opacity-80"
                      >
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                            a.wo_status === "completed"
                              ? "bg-emerald-100 text-emerald-700"
                              : a.wo_status === "escalated"
                                ? "bg-red-100 text-red-700"
                                : a.wo_status === "pending"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-cyan-100 text-cyan-700",
                          )}
                        >
                          工单 #{a.work_order_id} ·{" "}
                          {a.wo_status === "pending"
                            ? "待接单"
                            : a.wo_status === "accepted"
                              ? "已接单"
                              : a.wo_status === "processing"
                                ? "处置中"
                                : a.wo_status === "escalated"
                                  ? "已升级"
                                  : "已完成"}
                        </span>
                        {escalationBadge(a.wo_escalation_level)}
                        {onNavigateToWorkOrders && (
                          <ExternalLink className="h-3 w-3 text-slate-400" />
                        )}
                      </button>
                      <div className="mt-1 text-xs text-slate-500">
                        责任人：{a.wo_assignee}
                      </div>
                      <div className="mt-0.5 text-xs">
                        {deadlineCountdown(a.wo_deadline, a.wo_status)}
                      </div>
                    </div>
                  ) : a.status === "closed" ? (
                    <span className="text-xs text-slate-400">
                      <XCircle className="mr-1 inline h-3 w-3" />
                      未派单（已关闭）
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">未派单</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {!a.work_order_id && a.status !== "closed" && (
                    <button
                      onClick={() => setDispatchAlertId(a.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      <Send className="h-3.5 w-3.5" />
                      派单
                    </button>
                  )}
                  {a.work_order_id && a.status !== "closed" && (
                    <span className="text-xs text-slate-400">已派单</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dispatchAlertId !== null && (
        <DispatchModal
          alertId={dispatchAlertId}
          onClose={() => setDispatchAlertId(null)}
          onSuccess={() => {
            setDispatchAlertId(null);
          }}
        />
      )}
    </div>
  );
}
