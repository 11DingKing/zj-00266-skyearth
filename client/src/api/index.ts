const API_BASE = "/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "请求失败");
  return data.data as T;
}

export interface Alert {
  id: number;
  point_id: number;
  metric_id: number;
  severity: "warning" | "critical";
  status: "open" | "claimed" | "handling" | "closed";
  level: number;
  breach_count: number;
  min_value: number;
  max_value: number;
  first_breach_at: string;
  last_breach_at: string;
  claimed_by: string | null;
  claimed_at: string | null;
  handler: string | null;
  handled_at: string | null;
  handle_result: string | null;
  handle_note: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  point_code: string;
  point_name: string;
  metric_code: string;
  metric_name: string;
  unit: string | null;
  work_order_id?: number | null;
  wo_status?: string | null;
  wo_assignee?: string | null;
  wo_deadline?: string | null;
  wo_escalation_level?: number | null;
}

export interface WorkOrder {
  id: number;
  alert_id: number;
  assignee: string;
  status: "pending" | "accepted" | "processing" | "completed" | "escalated";
  deadline: string;
  escalation_level: number;
  escalation_rule_id: number | null;
  created_by: string | null;
  result: string | null;
  note: string | null;
  created_at: string;
  accepted_at: string | null;
  completed_at: string | null;
  escalated_at: string | null;
  updated_at: string;
  alert_severity: string;
  alert_status: string;
  point_id: number;
  metric_id: number;
  point_code: string;
  point_name: string;
  metric_code: string;
  metric_name: string;
  unit: string | null;
  is_overdue: number;
  logs?: WorkOrderLog[];
}

export interface WorkOrderLog {
  id: number;
  work_order_id: number;
  action: string;
  operator: string | null;
  note: string | null;
  created_at: string;
}

export interface WorkOrderStats {
  total: number;
  pending: number;
  processing: number;
  completed: number;
  escalated: number;
  overdue: number;
  avg_completion_minutes: number;
}

export interface DisposalByAssignee {
  assignee: string;
  total_orders: number;
  completed_orders: number;
  overdue_orders: number;
  escalated_orders: number;
  avg_response_minutes: number | null;
  avg_completion_minutes: number | null;
  completion_rate: number | null;
  overdue_rate: number | null;
}

export interface DisposalByPoint {
  point_id: number;
  point_code: string;
  point_name: string;
  total_alerts: number;
  total_orders: number;
  completed_orders: number;
  overdue_orders: number;
  avg_completion_minutes: number | null;
  overdue_rate: number | null;
}

export interface DisposalTrendItem {
  date: string;
  avg_response_minutes: number | null;
  avg_completion_minutes: number | null;
  completion_rate: number | null;
  overdue_rate: number | null;
}

export const api = {
  listAlerts: (params?: {
    status?: string;
    severity?: string;
    with_work_order?: boolean;
  }) =>
    request<Alert[]>(
      `/alerts${params?.with_work_order ? "?with_work_order=true" : ""}${
        params?.status ? `&status=${params.status}` : ""
      }${params?.severity ? `&severity=${params.severity}` : ""}`
    ),

  dispatchAlert: (id: number, data: { assignee: string; deadline_hours?: number; deadline?: string; created_by?: string; note?: string }) =>
    request<WorkOrder>(`/alerts/${id}/dispatch`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  claimAlert: (id: number, operator: string) =>
    request<Alert>(`/alerts/${id}/claim`, {
      method: "POST",
      body: JSON.stringify({ operator }),
    }),

  closeAlert: (id: number, data: { operator?: string; result?: string; note?: string }) =>
    request<Alert>(`/alerts/${id}/close`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  listWorkOrders: (params?: { status?: string; assignee?: string; overdue?: string }) =>
    request<WorkOrder[]>(
      `/work-orders${params?.status ? `?status=${params.status}` : ""}${
        params?.assignee ? `&assignee=${params.assignee}` : ""
      }${params?.overdue ? `&overdue=${params.overdue}` : ""}`
    ),

  getWorkOrderStats: () => request<WorkOrderStats>("/work-orders/stats"),

  acceptWorkOrder: (id: number, data?: { operator?: string; note?: string }) =>
    request<WorkOrder>(`/work-orders/${id}/accept`, {
      method: "POST",
      body: JSON.stringify(data || {}),
    }),

  processWorkOrder: (id: number, data?: { operator?: string; note?: string }) =>
    request<WorkOrder>(`/work-orders/${id}/process`, {
      method: "POST",
      body: JSON.stringify(data || {}),
    }),

  completeWorkOrder: (id: number, data?: { operator?: string; result?: string; note?: string }) =>
    request<WorkOrder>(`/work-orders/${id}/complete`, {
      method: "POST",
      body: JSON.stringify(data || {}),
    }),

  extendWorkOrder: (id: number, data: { extend_hours: number; operator?: string; note?: string }) =>
    request<WorkOrder>(`/work-orders/${id}/extend`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  escalateWorkOrder: (id: number, data?: { operator?: string; note?: string }) =>
    request<WorkOrder>(`/work-orders/${id}/escalate`, {
      method: "POST",
      body: JSON.stringify(data || {}),
    }),

  getDisposalStatsByAssignee: (params?: { start_time?: string; end_time?: string }) =>
    request<DisposalByAssignee[]>(
      `/stats/disposal-by-assignee${params?.start_time ? `?start_time=${params.start_time}` : ""}${
        params?.end_time ? `&end_time=${params.end_time}` : ""
      }`
    ),

  getDisposalStatsByPoint: (params?: { start_time?: string; end_time?: string }) =>
    request<DisposalByPoint[]>(
      `/stats/disposal-by-point${params?.start_time ? `?start_time=${params.start_time}` : ""}${
        params?.end_time ? `&end_time=${params.end_time}` : ""
      }`
    ),

  getDisposalTrend: (params?: { days?: number }) =>
    request<DisposalTrendItem[]>(
      `/stats/disposal-trend${params?.days ? `?days=${params.days}` : ""}`
    ),

  listEscalationRules: () => request<any[]>("/escalation-rules"),

  listPoints: () => request<any[]>("/points"),
};
