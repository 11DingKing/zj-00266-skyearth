import { useState, useEffect, useCallback } from "react";
import { useStore } from "@/store";
import { cn } from "@/lib/utils";
import type { WorkOrder } from "@/api";
import {
  ClipboardList,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Play,
  Pause,
  FastForward,
  TimerReset,
  ArrowUpCircle,
  X,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

function woStatusLabel(status: string) {
  switch (status) {
    case "pending":
      return "待接单";
    case "accepted":
      return "已接单";
    case "processing":
      return "处置中";
    case "completed":
      return "已完成";
    case "escalated":
      return "已升级";
    default:
      return status;
  }
}

function woStatusColor(status: string, isOverdue: number) {
  if (isOverdue && status !== "completed")
    return "bg-red-100 text-red-700 border-red-200";
  switch (status) {
    case "pending":
      return "bg-blue-100 text-blue-700 border-blue-200";
    case "accepted":
      return "bg-purple-100 text-purple-700 border-purple-200";
    case "processing":
      return "bg-cyan-100 text-cyan-700 border-cyan-200";
    case "completed":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "escalated":
      return "bg-red-100 text-red-700 border-red-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

function escalationBadge(level: number) {
  if (level === 0) return null;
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

function timeAgo(dateStr: string | null) {
  if (!dateStr) return "-";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  return `${days} 天前`;
}

function deadlineCountdown(deadline: string, status: string) {
  if (status === "completed") return null;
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
      className={cn(urgent ? "font-medium text-amber-600" : "text-slate-600")}
    >
      剩余 {hours}h{mins}m
    </span>
  );
}

interface ActionModalProps {
  wo: WorkOrder;
  action: "accept" | "process" | "complete" | "extend" | "escalate";
  onClose: () => void;
  onDone: () => void;
}

function ActionModal({ wo, action, onClose, onDone }: ActionModalProps) {
  const [note, setNote] = useState("");
  const [result, setResult] = useState("");
  const [extendHours, setExtendHours] = useState(4);
  const [operator, setOperator] = useState(wo.assignee);
  const [loading, setLoading] = useState(false);

  const store = useStore();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data: any = { operator, note: note.trim() || undefined };
      if (action === "complete") data.result = result.trim() || undefined;
      if (action === "extend") data.extend_hours = extendHours;

      switch (action) {
        case "accept":
          await store.acceptWorkOrder(wo.id, data);
          break;
        case "process":
          await store.processWorkOrder(wo.id, data);
          break;
        case "complete":
          await store.completeWorkOrder(wo.id, data);
          break;
        case "extend":
          await store.extendWorkOrder(wo.id, data);
          break;
        case "escalate":
          await store.escalateWorkOrder(wo.id, data);
          break;
      }
      onDone();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setLoading(false);
    }
  };

  const titles: Record<string, string> = {
    accept: "接单确认",
    process: "提交处置记录",
    complete: "完成工单",
    extend: "申请延期",
    escalate: "手动升级",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">
            {titles[action]}
          </h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100">
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>
        <div className="mb-4 rounded-lg bg-slate-50 p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">工单编号</span>
            <span className="font-mono font-medium text-slate-700">
              #{wo.id}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">监测点位</span>
            <span className="text-slate-700">{wo.point_name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">责任人</span>
            <span className="text-slate-700">{wo.assignee}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">截止时间</span>
            <span
              className={cn(wo.is_overdue ? "text-red-600" : "text-slate-700")}
            >
              {wo.deadline?.replace("T", " ")}
            </span>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          {action === "complete" && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                处置结果
              </label>
              <textarea
                value={result}
                onChange={(e) => setResult(e.target.value)}
                placeholder="请填写处置结果说明"
                rows={3}
                className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>
          )}
          {action === "extend" && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                延期时长（小时）
              </label>
              <select
                value={extendHours}
                onChange={(e) => setExtendHours(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              >
                <option value={2}>2 小时</option>
                <option value={4}>4 小时</option>
                <option value={8}>8 小时</option>
                <option value={24}>24 小时</option>
              </select>
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              备注
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="可选，补充说明"
              rows={2}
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
              disabled={loading}
              className="flex-1 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "提交中..." : "确认"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DetailModalProps {
  wo: WorkOrder;
  onClose: () => void;
  onAction: (
    wo: WorkOrder,
    action: "accept" | "process" | "complete" | "extend" | "escalate",
  ) => void;
}

function DetailModal({ wo, onClose, onAction }: DetailModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">
            工单 #{wo.id} 详情
          </h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100">
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-slate-500">监测点位</div>
            <div className="font-medium text-slate-800">
              {wo.point_name}
              <span className="ml-1 text-xs text-slate-400">
                ({wo.point_code})
              </span>
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-slate-500">监测指标</div>
            <div className="font-medium text-slate-800">
              {wo.metric_name}
              <span className="ml-1 text-xs text-slate-400">
                ({wo.metric_code})
              </span>
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-slate-500">责任人</div>
            <div className="font-medium text-slate-800">{wo.assignee}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-slate-500">告警级别</div>
            <div>
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
                  wo.alert_severity === "critical"
                    ? "bg-red-100 text-red-700 border-red-200"
                    : "bg-amber-100 text-amber-700 border-amber-200",
                )}
              >
                {wo.alert_severity === "critical" ? "严重" : "预警"}
              </span>
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-slate-500">截止时间</div>
            <div
              className={cn(
                "font-medium",
                wo.is_overdue ? "text-red-600" : "text-slate-800",
              )}
            >
              {wo.deadline?.replace("T", " ")}
              {deadlineCountdown(wo.deadline, wo.status)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-slate-500">升级等级</div>
            <div className="font-medium text-slate-800">
              {wo.escalation_level === 0
                ? "未升级"
                : `第 ${wo.escalation_level} 级`}
              {escalationBadge(wo.escalation_level)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-slate-500">创建时间</div>
            <div className="text-slate-700">
              {wo.created_at?.replace("T", " ")}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-slate-500">完成时间</div>
            <div className="text-slate-700">
              {wo.completed_at?.replace("T", " ") || "-"}
            </div>
          </div>
        </div>

        {wo.note && (
          <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <div className="mb-1 text-slate-500">备注</div>
            <div className="text-slate-700">{wo.note}</div>
          </div>
        )}

        {wo.result && (
          <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <div className="mb-1 text-emerald-600">处置结果</div>
            <div className="text-emerald-800">{wo.result}</div>
          </div>
        )}

        {wo.logs && wo.logs.length > 0 && (
          <div className="mb-4">
            <div className="mb-2 text-sm font-medium text-slate-700">
              处置日志
            </div>
            <div className="space-y-2">
              {wo.logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-slate-100 bg-slate-50 p-2 text-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700">
                      {log.action === "created" && "创建工单"}
                      {log.action === "accepted" && "接单"}
                      {log.action === "processed" && "处置记录"}
                      {log.action === "completed" && "完成"}
                      {log.action === "extended" && "延期"}
                      {log.action === "escalated" && "升级"}
                      {log.action === "auto_escalated" && "自动升级"}
                    </span>
                    <span className="text-xs text-slate-400">
                      {log.created_at?.replace("T", " ")}
                    </span>
                  </div>
                  {log.note && (
                    <div className="mt-1 text-slate-600">{log.note}</div>
                  )}
                  {log.operator && (
                    <div className="mt-0.5 text-xs text-slate-400">
                      操作人：{log.operator}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {wo.status !== "completed" && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {wo.status === "pending" && (
              <button
                onClick={() => onAction(wo, "accept")}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                接单
              </button>
            )}
            {(wo.status === "accepted" || wo.status === "processing") && (
              <>
                <button
                  onClick={() => onAction(wo, "process")}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-700"
                >
                  <Play className="h-4 w-4" />
                  更新处置
                </button>
                <button
                  onClick={() => onAction(wo, "complete")}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  完成工单
                </button>
              </>
            )}
            {wo.status === "escalated" && (
              <button
                onClick={() => onAction(wo, "complete")}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                完成工单
              </button>
            )}
            {wo.status !== "escalated" && (
              <>
                <button
                  onClick={() => onAction(wo, "extend")}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100"
                >
                  <TimerReset className="h-4 w-4" />
                  延期
                </button>
                <button
                  onClick={() => onAction(wo, "escalate")}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
                >
                  <ArrowUpCircle className="h-4 w-4" />
                  升级
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function WorkOrderList() {
  const workOrders = useStore((s) => s.workOrders);
  const workOrderStats = useStore((s) => s.workOrderStats);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [selectedWo, setSelectedWo] = useState<WorkOrder | null>(null);
  const [actionWo, setActionWo] = useState<WorkOrder | null>(null);
  const [actionType, setActionType] = useState<
    "accept" | "process" | "complete" | "extend" | "escalate" | null
  >(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const filtered = workOrders.filter((wo) => {
    if (statusFilter !== "all" && wo.status !== statusFilter) return false;
    if (overdueOnly && !wo.is_overdue) return false;
    return true;
  });

  const stats = workOrderStats || {
    total: 0,
    pending: 0,
    processing: 0,
    completed: 0,
    escalated: 0,
    overdue: 0,
    avg_completion_minutes: 0,
  };

  const handleAction = useCallback(
    (
      wo: WorkOrder,
      action: "accept" | "process" | "complete" | "extend" | "escalate",
    ) => {
      setActionWo(wo);
      setActionType(action);
    },
    [],
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-sm text-slate-500">工单总数</div>
          <div className="mt-1 text-2xl font-bold text-slate-800">
            {stats.total}
          </div>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
          <div className="text-sm text-blue-600">待接单</div>
          <div className="mt-1 text-2xl font-bold text-blue-700">
            {stats.pending}
          </div>
        </div>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <div className="flex items-center gap-1 text-sm text-red-600">
            <AlertTriangle className="h-4 w-4" />
            超时/升级
          </div>
          <div className="mt-1 text-2xl font-bold text-red-700">
            {stats.overdue + stats.escalated}
          </div>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <div className="text-sm text-emerald-600">平均完成时间</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">
            {stats.avg_completion_minutes > 0
              ? `${Math.round(stats.avg_completion_minutes)} 分钟`
              : "-"}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-600">状态：</span>
          {[
            { v: "all", label: "全部" },
            { v: "pending", label: "待接单" },
            { v: "accepted", label: "已接单" },
            { v: "processing", label: "处置中" },
            { v: "completed", label: "已完成" },
            { v: "escalated", label: "已升级" },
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
        <button
          onClick={() => setOverdueOnly(!overdueOnly)}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-3 py-1 text-sm",
            overdueOnly
              ? "bg-red-600 text-white"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200",
          )}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          仅看超时
        </button>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 text-left font-medium">工单ID</th>
              <th className="px-4 py-3 text-left font-medium">监测点位</th>
              <th className="px-4 py-3 text-left font-medium">告警级别</th>
              <th className="px-4 py-3 text-left font-medium">责任人</th>
              <th className="px-4 py-3 text-left font-medium">状态</th>
              <th className="px-4 py-3 text-left font-medium">截止/倒计时</th>
              <th className="px-4 py-3 text-left font-medium">升级</th>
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
                  暂无工单数据
                </td>
              </tr>
            )}
            {filtered.map((wo) => (
              <tr
                key={wo.id}
                className={cn(
                  "hover:bg-slate-50",
                  wo.is_overdue && wo.status !== "completed" && "bg-red-50/50",
                )}
              >
                <td className="px-4 py-3 font-mono text-slate-700">#{wo.id}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-800">
                    {wo.point_name}
                  </div>
                  <div className="text-xs text-slate-500">{wo.metric_name}</div>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
                      wo.alert_severity === "critical"
                        ? "bg-red-100 text-red-700 border-red-200"
                        : "bg-amber-100 text-amber-700 border-amber-200",
                    )}
                  >
                    <AlertTriangle className="h-3 w-3" />
                    {wo.alert_severity === "critical" ? "严重" : "预警"}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-700">{wo.assignee}</td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
                      woStatusColor(wo.status, wo.is_overdue),
                    )}
                  >
                    {wo.status === "completed" ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : wo.is_overdue ? (
                      <AlertTriangle className="h-3 w-3" />
                    ) : (
                      <Clock className="h-3 w-3" />
                    )}
                    {woStatusLabel(wo.status)}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="text-xs text-slate-500">
                    {wo.deadline?.replace("T", " ").substring(0, 16)}
                  </div>
                  <div className="text-xs">
                    {deadlineCountdown(wo.deadline, wo.status)}
                  </div>
                </td>
                <td className="px-4 py-3">
                  {wo.escalation_level === 0 ? (
                    <span className="text-xs text-slate-400">-</span>
                  ) : (
                    escalationBadge(wo.escalation_level)
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setSelectedWo(wo)}
                      className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      详情
                    </button>
                    {wo.status === "pending" && (
                      <button
                        onClick={() => handleAction(wo, "accept")}
                        className="rounded-md bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
                      >
                        接单
                      </button>
                    )}
                    {(wo.status === "accepted" ||
                      wo.status === "processing") && (
                      <button
                        onClick={() => handleAction(wo, "complete")}
                        className="rounded-md bg-emerald-600 px-2 py-1 text-xs text-white hover:bg-emerald-700"
                      >
                        完成
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedWo && (
        <DetailModal
          wo={selectedWo}
          onClose={() => setSelectedWo(null)}
          onAction={(wo, action) => {
            setSelectedWo(null);
            handleAction(wo, action);
          }}
        />
      )}

      {actionWo && actionType && (
        <ActionModal
          wo={actionWo}
          action={actionType}
          onClose={() => {
            setActionWo(null);
            setActionType(null);
          }}
          onDone={() => {
            setActionWo(null);
            setActionType(null);
          }}
        />
      )}
    </div>
  );
}
