import { useEffect, useState } from "react";
import { useStore } from "@/store";
import { cn } from "@/lib/utils";
import AlertList from "@/components/AlertList";
import WorkOrderList from "@/components/WorkOrderList";
import DisposalStats from "@/components/DisposalStats";
import {
  AlertTriangle,
  ClipboardList,
  BarChart3,
  RefreshCw,
} from "lucide-react";

type TabKey = "alerts" | "workorders" | "stats";

const tabs: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  {
    key: "alerts",
    label: "告警中心",
    icon: <AlertTriangle className="h-4 w-4" />,
  },
  {
    key: "workorders",
    label: "工单管理",
    icon: <ClipboardList className="h-4 w-4" />,
  },
  {
    key: "stats",
    label: "处置统计",
    icon: <BarChart3 className="h-4 w-4" />,
  },
];

export default function Home() {
  const [activeTab, setActiveTab] = useState<TabKey>("alerts");
  const [refreshing, setRefreshing] = useState(false);
  const fetchAll = useStore((s) => s.fetchAll);
  const loading = useStore((s) => s.loading);
  const alerts = useStore((s) => s.alerts);
  const workOrders = useStore((s) => s.workOrders);
  const workOrderStats = useStore((s) => s.workOrderStats);

  useEffect(() => {
    fetchAll();
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  };

  const alertStats = {
    open: alerts.filter((a) => a.status === "open").length,
    handling: alerts.filter(
      (a) => a.status === "handling" || a.status === "claimed",
    ).length,
    closed: alerts.filter((a) => a.status === "closed").length,
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/30">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-800">监测预警系统</h1>
              <p className="text-xs text-slate-500">
                告警 → 派单 → 处置 → 升级 · 全链条管理
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden items-center gap-4 text-xs text-slate-500 sm:flex">
              <span>
                告警 <strong className="text-slate-700">{alerts.length}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                工单{" "}
                <strong className="text-slate-700">
                  {workOrderStats?.total ?? workOrders.length}
                </strong>
              </span>
              {workOrderStats && workOrderStats.overdue > 0 && (
                <>
                  <span className="text-slate-300">|</span>
                  <span className="font-medium text-red-600">
                    超时 {workOrderStats.overdue}
                  </span>
                </>
              )}
            </div>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={cn("h-4 w-4", refreshing && "animate-spin")}
              />
              刷新
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-4">
        <div className="mb-4 flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-medium transition-colors",
                activeTab === tab.key
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50",
              )}
            >
              {tab.icon}
              {tab.label}
              {tab.key === "alerts" && alertStats.open > 0 && (
                <span
                  className={cn(
                    "ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold",
                    activeTab === "alerts"
                      ? "bg-white/20 text-white"
                      : "bg-red-100 text-red-700",
                  )}
                >
                  {alertStats.open}
                </span>
              )}
              {tab.key === "workorders" &&
                workOrderStats &&
                workOrderStats.overdue > 0 && (
                  <span
                    className={cn(
                      "ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold",
                      activeTab === "workorders"
                        ? "bg-white/20 text-white"
                        : "bg-red-100 text-red-700",
                    )}
                  >
                    {workOrderStats.overdue}
                  </span>
                )}
            </button>
          ))}
        </div>

        {loading && (
          <div className="mb-4 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
            <RefreshCw className="h-4 w-4 animate-spin" />
            数据加载中...
          </div>
        )}

        <div className={cn(activeTab !== "alerts" && "hidden")}>
          <AlertList
            onNavigateToWorkOrders={() => setActiveTab("workorders")}
          />
        </div>
        <div className={cn(activeTab !== "workorders" && "hidden")}>
          <WorkOrderList />
        </div>
        <div className={cn(activeTab !== "stats" && "hidden")}>
          <DisposalStats />
        </div>
      </div>
    </div>
  );
}
