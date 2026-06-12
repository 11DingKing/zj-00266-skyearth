const express = require("express");
const router = express.Router();
const services = require("./services");

router.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

router.get("/source-types", (req, res) => {
  res.json({ data: services.listDataSourceTypes() });
});

router.get("/metric-types", (req, res) => {
  res.json({ data: services.listMetricTypes() });
});

router.get("/points", (req, res) => {
  res.json({ data: services.listPoints() });
});

router.get("/points/:id", (req, res) => {
  const point = services.getPoint(Number(req.params.id));
  if (!point) return res.status(404).json({ error: "点位不存在" });
  res.json({ data: point });
});

router.post("/points", (req, res) => {
  const { code, name } = req.body || {};
  if (!code || !name) {
    return res.status(400).json({ error: "code 和 name 为必填字段" });
  }
  try {
    const point = services.createPoint(req.body);
    res.json({ data: point });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put("/points/:id", (req, res) => {
  const id = Number(req.params.id);
  try {
    const point = services.updatePoint(id, req.body);
    if (!point) return res.status(404).json({ error: "点位不存在" });
    res.json({ data: point });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete("/points/:id", (req, res) => {
  const id = Number(req.params.id);
  const result = services.deletePoint(id);
  res.json({ data: { deleted: result.changes } });
});

router.get("/alert-rules", (req, res) => {
  res.json({ data: services.listAlertRules() });
});

router.post("/alert-rules", (req, res) => {
  const { metric_id } = req.body || {};
  if (!metric_id)
    return res.status(400).json({ error: "metric_id 为必填字段" });
  try {
    const result = services.createAlertRule(req.body);
    res.json({ data: { id: result.lastInsertRowid } });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post("/observations", (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body) ? body : [body];
  const created = [];
  const errors = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const { point_id, source_type_id, metric_id, value, observed_at } = item;
    if (
      !point_id ||
      !source_type_id ||
      !metric_id ||
      value === undefined ||
      !observed_at
    ) {
      errors.push({
        index: i,
        error:
          "缺少必填字段: point_id, source_type_id, metric_id, value, observed_at",
      });
      continue;
    }
    try {
      services.validateObservationData(item);
      const obs = services.insertObservation(item);
      created.push(obs);
    } catch (err) {
      errors.push({ index: i, error: err.message });
    }
  }

  res.json({
    data: { created_count: created.length, created, errors },
  });
});

router.post("/observations/batch", (req, res) => {
  const items = req.body || [];
  if (!Array.isArray(items)) {
    return res.status(400).json({ error: "请求体必须为数组" });
  }
  const created = [];
  const errors = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const { point_id, source_type_id, metric_id, value, observed_at } = item;
    if (
      !point_id ||
      !source_type_id ||
      !metric_id ||
      value === undefined ||
      !observed_at
    ) {
      errors.push({ index: i, error: "缺少必填字段" });
      continue;
    }
    try {
      services.validateObservationData(item);
      created.push(services.insertObservation(item));
    } catch (err) {
      errors.push({ index: i, error: err.message });
    }
  }
  res.json({ data: { created_count: created.length, errors } });
});

router.get("/observations", (req, res) => {
  const params = {
    point_id: req.query.point_id ? Number(req.query.point_id) : undefined,
    source_type_id: req.query.source_type_id
      ? Number(req.query.source_type_id)
      : undefined,
    metric_id: req.query.metric_id ? Number(req.query.metric_id) : undefined,
    start_time: req.query.start_time,
    end_time: req.query.end_time,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
    offset: req.query.offset ? Number(req.query.offset) : undefined,
  };
  res.json({ data: services.listObservations(params) });
});

router.get("/alerts", (req, res) => {
  const withWo = req.query.with_work_order === "true";
  const params = {
    point_id: req.query.point_id ? Number(req.query.point_id) : undefined,
    metric_id: req.query.metric_id ? Number(req.query.metric_id) : undefined,
    status: req.query.status,
    severity: req.query.severity,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
    offset: req.query.offset ? Number(req.query.offset) : undefined,
  };
  if (withWo) {
    res.json({ data: services.listAlertsWithWorkOrder(params) });
  } else {
    res.json({ data: services.listAlerts(params) });
  }
});

router.get("/alerts/:id", (req, res) => {
  const alert = services.getAlert(Number(req.params.id));
  if (!alert) return res.status(404).json({ error: "告警不存在" });
  res.json({ data: alert });
});

router.post("/alerts/:id/claim", (req, res) => {
  const id = Number(req.params.id);
  const { operator } = req.body || {};
  if (!operator) return res.status(400).json({ error: "operator 为必填字段" });
  const result = services.claimAlert(id, operator);
  if (result && result.error)
    return res.status(400).json({ error: result.error });
  if (!result) return res.status(404).json({ error: "告警不存在" });
  res.json({ data: result });
});

router.post("/alerts/:id/handle", (req, res) => {
  const id = Number(req.params.id);
  const result = services.handleAlert(id, req.body || {});
  if (!result) return res.status(404).json({ error: "告警不存在" });
  res.json({ data: result });
});

router.post("/alerts/:id/close", (req, res) => {
  const id = Number(req.params.id);
  const result = services.closeAlert(id, req.body || {});
  if (!result) return res.status(404).json({ error: "告警不存在" });
  res.json({ data: result });
});

router.post("/alerts/:id/dispatch", (req, res) => {
  const id = Number(req.params.id);
  const result = services.dispatchAlert(id, req.body || {});
  if (result && result.error)
    return res.status(400).json({ error: result.error });
  res.json({ data: result });
});

router.get("/work-orders", (req, res) => {
  const params = {
    status: req.query.status,
    assignee: req.query.assignee,
    overdue: req.query.overdue,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
    offset: req.query.offset ? Number(req.query.offset) : undefined,
  };
  res.json({ data: services.listWorkOrders(params) });
});

router.get("/work-orders/stats", (req, res) => {
  res.json({ data: services.getWorkOrderStats() });
});

router.get("/work-orders/:id", (req, res) => {
  const wo = services.getWorkOrder(Number(req.params.id));
  if (!wo) return res.status(404).json({ error: "工单不存在" });
  res.json({ data: wo });
});

router.post("/work-orders/:id/accept", (req, res) => {
  const id = Number(req.params.id);
  const result = services.acceptWorkOrder(id, req.body || {});
  if (result && result.error)
    return res.status(400).json({ error: result.error });
  res.json({ data: result });
});

router.post("/work-orders/:id/process", (req, res) => {
  const id = Number(req.params.id);
  const result = services.processWorkOrder(id, req.body || {});
  if (result && result.error)
    return res.status(400).json({ error: result.error });
  res.json({ data: result });
});

router.post("/work-orders/:id/complete", (req, res) => {
  const id = Number(req.params.id);
  const result = services.completeWorkOrder(id, req.body || {});
  if (result && result.error)
    return res.status(400).json({ error: result.error });
  res.json({ data: result });
});

router.post("/work-orders/:id/extend", (req, res) => {
  const id = Number(req.params.id);
  const result = services.extendWorkOrder(id, req.body || {});
  if (result && result.error)
    return res.status(400).json({ error: result.error });
  res.json({ data: result });
});

router.post("/work-orders/:id/escalate", (req, res) => {
  const id = Number(req.params.id);
  const result = services.escalateWorkOrder(id, req.body || {});
  if (result && result.error)
    return res.status(400).json({ error: result.error });
  res.json({ data: result });
});

router.post("/escalation/check", (req, res) => {
  const result = services.checkAndEscalateOverdue();
  res.json({ data: result });
});

router.get("/escalation-rules", (req, res) => {
  res.json({ data: services.listEscalationRules() });
});

router.get("/stats/observations-series", (req, res) => {
  const params = {
    point_id: req.query.point_id ? Number(req.query.point_id) : undefined,
    metric_id: req.query.metric_id ? Number(req.query.metric_id) : undefined,
    start_time: req.query.start_time,
    end_time: req.query.end_time,
  };
  if (!params.point_id || !params.metric_id) {
    return res.status(400).json({ error: "point_id 和 metric_id 为必填参数" });
  }
  res.json({ data: services.getObservationSeries(params) });
});

router.get("/stats/alerts", (req, res) => {
  const params = {
    point_id: req.query.point_id ? Number(req.query.point_id) : undefined,
    start_time: req.query.start_time,
    end_time: req.query.end_time,
  };
  res.json({ data: services.getAlertStats(params) });
});

router.get("/stats/disposal-by-assignee", (req, res) => {
  const params = {
    start_time: req.query.start_time,
    end_time: req.query.end_time,
  };
  res.json({ data: services.getDisposalStatsByAssignee(params) });
});

router.get("/stats/disposal-by-point", (req, res) => {
  const params = {
    start_time: req.query.start_time,
    end_time: req.query.end_time,
  };
  res.json({ data: services.getDisposalStatsByPoint(params) });
});

router.get("/stats/disposal-trend", (req, res) => {
  const params = {
    days: req.query.days ? Number(req.query.days) : 14,
  };
  res.json({ data: services.getDisposalTrend(params) });
});

module.exports = router;
