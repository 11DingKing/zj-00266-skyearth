import { create } from "zustand";
import {
  Alert,
  WorkOrder,
  WorkOrderStats,
  DisposalByAssignee,
  DisposalByPoint,
  DisposalTrendItem,
  api,
} from "@/api";

interface AppState {
  alerts: Alert[];
  workOrders: WorkOrder[];
  workOrderStats: WorkOrderStats | null;
  disposalByAssignee: DisposalByAssignee[];
  disposalByPoint: DisposalByPoint[];
  disposalTrend: DisposalTrendItem[];
  loading: boolean;
  error: string | null;

  fetchAlerts: () => Promise<void>;
  fetchWorkOrders: () => Promise<void>;
  fetchWorkOrderStats: () => Promise<void>;
  fetchDisposalByAssignee: () => Promise<void>;
  fetchDisposalByPoint: () => Promise<void>;
  fetchDisposalTrend: () => Promise<void>;
  fetchAll: () => Promise<void>;

  dispatchAlert: (id: number, data: any) => Promise<any>;
  acceptWorkOrder: (id: number, data?: any) => Promise<any>;
  processWorkOrder: (id: number, data?: any) => Promise<any>;
  completeWorkOrder: (id: number, data?: any) => Promise<any>;
  extendWorkOrder: (id: number, data: any) => Promise<any>;
  escalateWorkOrder: (id: number, data?: any) => Promise<any>;
}

export const useStore = create<AppState>((set, get) => ({
  alerts: [],
  workOrders: [],
  workOrderStats: null,
  disposalByAssignee: [],
  disposalByPoint: [],
  disposalTrend: [],
  loading: false,
  error: null,

  fetchAlerts: async () => {
    try {
      const data = await api.listAlerts({ with_work_order: true });
      set({ alerts: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchWorkOrders: async () => {
    try {
      const data = await api.listWorkOrders();
      set({ workOrders: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchWorkOrderStats: async () => {
    try {
      const data = await api.getWorkOrderStats();
      set({ workOrderStats: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchDisposalByAssignee: async () => {
    try {
      const data = await api.getDisposalStatsByAssignee();
      set({ disposalByAssignee: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchDisposalByPoint: async () => {
    try {
      const data = await api.getDisposalStatsByPoint();
      set({ disposalByPoint: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchDisposalTrend: async () => {
    try {
      const data = await api.getDisposalTrend({ days: 14 });
      set({ disposalTrend: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchAll: async () => {
    set({ loading: true });
    await Promise.all([
      get().fetchAlerts(),
      get().fetchWorkOrders(),
      get().fetchWorkOrderStats(),
      get().fetchDisposalByAssignee(),
      get().fetchDisposalByPoint(),
      get().fetchDisposalTrend(),
    ]);
    set({ loading: false });
  },

  dispatchAlert: async (id: number, data: any) => {
    try {
      const result = await api.dispatchAlert(id, data);
      await get().fetchAlerts();
      await get().fetchWorkOrders();
      await get().fetchWorkOrderStats();
      return result;
    } catch (e: any) {
      set({ error: e.message });
      throw e;
    }
  },

  acceptWorkOrder: async (id: number, data?: any) => {
    try {
      const result = await api.acceptWorkOrder(id, data);
      await get().fetchAlerts();
      await get().fetchWorkOrders();
      await get().fetchWorkOrderStats();
      await get().fetchDisposalByAssignee();
      await get().fetchDisposalByPoint();
      await get().fetchDisposalTrend();
      return result;
    } catch (e: any) {
      set({ error: e.message });
      throw e;
    }
  },

  processWorkOrder: async (id: number, data?: any) => {
    try {
      const result = await api.processWorkOrder(id, data);
      await get().fetchAlerts();
      await get().fetchWorkOrders();
      await get().fetchWorkOrderStats();
      return result;
    } catch (e: any) {
      set({ error: e.message });
      throw e;
    }
  },

  completeWorkOrder: async (id: number, data?: any) => {
    try {
      const result = await api.completeWorkOrder(id, data);
      await get().fetchAlerts();
      await get().fetchWorkOrders();
      await get().fetchWorkOrderStats();
      await get().fetchDisposalByAssignee();
      await get().fetchDisposalByPoint();
      await get().fetchDisposalTrend();
      return result;
    } catch (e: any) {
      set({ error: e.message });
      throw e;
    }
  },

  extendWorkOrder: async (id: number, data: any) => {
    try {
      const result = await api.extendWorkOrder(id, data);
      await get().fetchAlerts();
      await get().fetchWorkOrders();
      await get().fetchWorkOrderStats();
      return result;
    } catch (e: any) {
      set({ error: e.message });
      throw e;
    }
  },

  escalateWorkOrder: async (id: number, data?: any) => {
    try {
      const result = await api.escalateWorkOrder(id, data);
      await get().fetchAlerts();
      await get().fetchWorkOrders();
      await get().fetchWorkOrderStats();
      await get().fetchDisposalByAssignee();
      await get().fetchDisposalByPoint();
      await get().fetchDisposalTrend();
      return result;
    } catch (e: any) {
      set({ error: e.message });
      throw e;
    }
  },
}));
