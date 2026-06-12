const db = require("./db");

const SEVERITY = {
  NORMAL: "normal",
  WARNING: "warning",
  CRITICAL: "critical",
};

const ALERT_STATUS = {
  OPEN: "open",
  CLAIMED: "claimed",
  HANDLING: "handling",
  CLOSED: "closed",
};

const WORK_ORDER_STATUS = {
  PENDING: "pending",
  ACCEPTED: "accepted",
  PROCESSING: "processing",
  COMPLETED: "completed",
  ESCALATED: "escalated",
};

function createDataSources() {
  const existing = db
    .prepare("SELECT COUNT(*) as cnt FROM data_source_types")
    .get().cnt;
  if (existing > 0) return;
  const insert = db.prepare(
    "INSERT INTO data_source_types (type_code, type_name, description) VALUES (?, ?, ?)",
  );
  const tx = db.transaction(() => {
    insert.run("satellite", "卫星遥感", "卫星反演数据");
    insert.run("drone", "无人机航测", "无人机航拍数据");
    insert.run("ground_sensor", "地面传感器", "地面墒情与气象站");
  });
  tx();
}

function ensureMetricTypes() {
  const existing = db
    .prepare("SELECT COUNT(*) as cnt FROM metric_types")
    .get().cnt;
  if (existing > 0) return;
  const sources = db
    .prepare("SELECT id, type_code FROM data_source_types")
    .all();
  const sourceMap = {};
  sources.forEach((s) => {
    sourceMap[s.type_code] = s.id;
  });

  const insert = db.prepare(
    "INSERT INTO metric_types (metric_code, metric_name, unit, source_type_id, description) VALUES (?, ?, ?, ?, ?)",
  );
  const tx = db.transaction(() => {
    insert.run(
      "ndvi",
      "植被指数 NDVI",
      null,
      sourceMap.satellite,
      "归一化植被指数",
    );
    insert.run(
      "coverage",
      "植被覆盖度",
      "%",
      sourceMap.drone,
      "植被覆盖度百分比",
    );
    insert.run(
      "soil_moisture",
      "土壤墒情",
      "%",
      sourceMap.ground_sensor,
      "土壤体积含水量",
    );
    insert.run(
      "air_temp",
      "气温",
      "°C",
      sourceMap.ground_sensor,
      "近地面空气温度",
    );
    insert.run(
      "air_humidity",
      "空气湿度",
      "%",
      sourceMap.ground_sensor,
      "近地面空气相对湿度",
    );
    insert.run(
      "rainfall",
      "降雨量",
      "mm",
      sourceMap.ground_sensor,
      "累计降雨量",
    );
  });
  tx();
}

function ensureBaseData() {
  createDataSources();
  ensureMetricTypes();
  ensureEscalationRules();
}

function ensureEscalationRules() {
  const existing = db
    .prepare("SELECT COUNT(*) as cnt FROM escalation_rules")
    .get().cnt;
  if (existing > 0) return;
  const insert = db.prepare(
    "INSERT INTO escalation_rules (name, level, timeout_hours, action_type, action_config, enabled) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const tx = db.transaction(() => {
    insert.run(
      "一级超时升级",
      1,
      2,
      "notify",
      '{"message":"工单超时2小时未处理，已升级至二级通知"}',
      1,
    );
    insert.run(
      "二级超时升级",
      2,
      4,
      "reassign",
      '{"message":"工单超时4小时未处理，已升级至主管"}',
      1,
    );
    insert.run(
      "三级超时升级",
      3,
      8,
      "escalate_critical",
      '{"message":"工单超时8小时未处理，已升级为紧急事件"}',
      1,
    );
  });
  tx();
}

ensureBaseData();

function validateSourceMetricMatch(sourceTypeId, metricId) {
  const metric = db
    .prepare("SELECT * FROM metric_types WHERE id = ?")
    .get(metricId);
  if (!metric) {
    throw new Error(`指标 ID ${metricId} 不存在`);
  }
  const source = db
    .prepare("SELECT * FROM data_source_types WHERE id = ?")
    .get(sourceTypeId);
  if (!source) {
    throw new Error(`数据源类型 ID ${sourceTypeId} 不存在`);
  }
  if (metric.source_type_id !== sourceTypeId) {
    const expectedSource = db
      .prepare("SELECT * FROM data_source_types WHERE id = ?")
      .get(metric.source_type_id);
    throw new Error(
      `来源与指标不匹配：指标 [${metric.metric_name}] 只能由 [${expectedSource ? expectedSource.type_name : "未知来源"}] 产生，当前使用的是 [${source.type_name}]`,
    );
  }
  return { metric, source };
}

function validatePointSourceBinding(pointId, sourceTypeId) {
  const binding = db
    .prepare(
      "SELECT * FROM point_data_sources WHERE point_id = ? AND source_type_id = ? AND status = 'active'",
    )
    .get(pointId, sourceTypeId);
  if (!binding) {
    const point = db
      .prepare("SELECT * FROM monitoring_points WHERE id = ?")
      .get(pointId);
    const source = db
      .prepare("SELECT * FROM data_source_types WHERE id = ?")
      .get(sourceTypeId);
    if (!point) {
      throw new Error(`点位 ID ${pointId} 不存在`);
    }
    if (!source) {
      throw new Error(`数据源类型 ID ${sourceTypeId} 不存在`);
    }
    throw new Error(
      `点位未挂接该来源：点位 [${point.name}] 未挂接 [${source.type_name}] 数据源，或该数据源已停用`,
    );
  }
  return binding;
}

function validateObservationData(data) {
  const { point_id, source_type_id, metric_id } = data;
  validatePointSourceBinding(point_id, source_type_id);
  return validateSourceMetricMatch(source_type_id, metric_id);
}

function getDataSourceByCode(code) {
  return db
    .prepare("SELECT * FROM data_source_types WHERE type_code = ?")
    .get(code);
}

function getMetricByCode(code) {
  return db
    .prepare("SELECT * FROM metric_types WHERE metric_code = ?")
    .get(code);
}

function listPoints() {
  const points = db
    .prepare("SELECT * FROM monitoring_points ORDER BY created_at DESC")
    .all();
  return points.map((p) => {
    const sources = db
      .prepare(
        `
      SELECT pds.*, dst.type_code, dst.type_name
      FROM point_data_sources pds
      JOIN data_source_types dst ON dst.id = pds.source_type_id
      WHERE pds.point_id = ?
    `,
      )
      .all(p.id);
    return { ...p, data_sources: sources };
  });
}

function getPoint(id) {
  const point = db
    .prepare("SELECT * FROM monitoring_points WHERE id = ?")
    .get(id);
  if (!point) return null;
  const sources = db
    .prepare(
      `
    SELECT pds.*, dst.type_code, dst.type_name
    FROM point_data_sources pds
    JOIN data_source_types dst ON dst.id = pds.source_type_id
    WHERE pds.point_id = ?
  `,
    )
    .all(id);
  return { ...point, data_sources: sources };
}

function createPoint(data) {
  const stmt = db.prepare(`
    INSERT INTO monitoring_points (code, name, description, latitude, longitude, ecosystem_type)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    data.code,
    data.name,
    data.description || null,
    data.latitude || null,
    data.longitude || null,
    data.ecosystem_type || null,
  );
  const pointId = info.lastInsertRowid;

  if (data.data_sources && Array.isArray(data.data_sources)) {
    const validSourceIds = db
      .prepare("SELECT id FROM data_source_types")
      .all()
      .map((s) => s.id);

    const linkStmt = db.prepare(`
      INSERT OR IGNORE INTO point_data_sources (point_id, source_type_id, device_id, status)
      VALUES (?, ?, ?, ?)
    `);
    data.data_sources.forEach((ds) => {
      if (!validSourceIds.includes(ds.source_type_id)) {
        throw new Error(
          `数据源类型 ID ${ds.source_type_id} 无效，有效 ID 为 [${validSourceIds.join(", ")}]`,
        );
      }
      linkStmt.run(
        pointId,
        ds.source_type_id,
        ds.device_id || null,
        ds.status || "active",
      );
    });
  }
  return getPoint(pointId);
}

function updatePoint(id, data) {
  const point = db
    .prepare("SELECT * FROM monitoring_points WHERE id = ?")
    .get(id);
  if (!point) return null;
  const stmt = db.prepare(`
    UPDATE monitoring_points SET
      code = COALESCE(?, code),
      name = COALESCE(?, name),
      description = ?,
      latitude = ?,
      longitude = ?,
      ecosystem_type = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `);
  stmt.run(
    data.code ?? point.code,
    data.name ?? point.name,
    data.description !== undefined ? data.description : point.description,
    data.latitude !== undefined ? data.latitude : point.latitude,
    data.longitude !== undefined ? data.longitude : point.longitude,
    data.ecosystem_type !== undefined
      ? data.ecosystem_type
      : point.ecosystem_type,
    id,
  );
  return getPoint(id);
}

function deletePoint(id) {
  return db.prepare("DELETE FROM monitoring_points WHERE id = ?").run(id);
}

function getAlertRule(metricId) {
  return db
    .prepare("SELECT * FROM alert_rules WHERE metric_id = ? AND enabled = 1")
    .get(metricId);
}

function createAlertRule(rule) {
  const metric = db
    .prepare("SELECT * FROM metric_types WHERE id = ?")
    .get(rule.metric_id);
  if (!metric) {
    throw new Error(`指标 ID ${rule.metric_id} 不存在`);
  }
  const stmt = db.prepare(`
    INSERT INTO alert_rules (metric_id, min_normal, max_normal, warn_threshold, critical_threshold, enabled)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  return stmt.run(
    rule.metric_id,
    rule.min_normal !== undefined ? rule.min_normal : null,
    rule.max_normal !== undefined ? rule.max_normal : null,
    rule.warn_threshold !== undefined ? rule.warn_threshold : null,
    rule.critical_threshold !== undefined ? rule.critical_threshold : null,
    rule.enabled !== undefined ? (rule.enabled ? 1 : 0) : 1,
  );
}

function listAlertRules() {
  return db
    .prepare(
      `
    SELECT ar.*, mt.metric_code, mt.metric_name, mt.unit
    FROM alert_rules ar
    JOIN metric_types mt ON mt.id = ar.metric_id
  `,
    )
    .all();
}

function evaluateBreach(value, rule) {
  let severity = SEVERITY.NORMAL;
  let breachRatio = 0;

  if (rule.max_normal !== null && value > rule.max_normal) {
    const diff = value - rule.max_normal;
    if (rule.critical_threshold !== null && diff >= rule.critical_threshold) {
      severity = SEVERITY.CRITICAL;
      breachRatio = diff / (rule.warn_threshold || 1);
    } else if (rule.warn_threshold !== null && diff >= rule.warn_threshold) {
      severity = SEVERITY.WARNING;
      breachRatio = diff / rule.warn_threshold;
    }
  } else if (rule.min_normal !== null && value < rule.min_normal) {
    const diff = rule.min_normal - value;
    if (rule.critical_threshold !== null && diff >= rule.critical_threshold) {
      severity = SEVERITY.CRITICAL;
      breachRatio = diff / (rule.warn_threshold || 1);
    } else if (rule.warn_threshold !== null && diff >= rule.warn_threshold) {
      severity = SEVERITY.WARNING;
      breachRatio = diff / rule.warn_threshold;
    }
  }

  return { severity, breachRatio };
}

function insertObservation(data) {
  validateObservationData(data);
  const stmt = db.prepare(`
    INSERT INTO observations (point_id, source_type_id, metric_id, value, observed_at, extra_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    data.point_id,
    data.source_type_id,
    data.metric_id,
    data.value,
    data.observed_at,
    data.extra_json ? JSON.stringify(data.extra_json) : null,
  );
  const obsId = info.lastInsertRowid;
  processAlertForObservation({ ...data, id: obsId });
  return db.prepare("SELECT * FROM observations WHERE id = ?").get(obsId);
}

function processAlertForObservation(obs) {
  const rule = getAlertRule(obs.metric_id);
  if (!rule) return null;

  const { severity, breachRatio } = evaluateBreach(obs.value, rule);
  if (severity === SEVERITY.NORMAL) return null;

  const openAlert = db
    .prepare(
      `
    SELECT * FROM alerts
    WHERE point_id = ? AND metric_id = ? AND status IN ('open', 'claimed', 'handling')
    ORDER BY id DESC LIMIT 1
  `,
    )
    .get(obs.point_id, obs.metric_id);

  if (openAlert) {
    const newBreachCount = openAlert.breach_count + 1;
    const newLevel = Math.min(5, 1 + Math.floor(newBreachCount / 3));
    const newMin = Math.min(openAlert.min_value, obs.value);
    const newMax = Math.max(openAlert.max_value, obs.value);
    const newSeverity =
      severity === SEVERITY.CRITICAL || openAlert.severity === SEVERITY.CRITICAL
        ? SEVERITY.CRITICAL
        : severity;

    db.prepare(
      `
      UPDATE alerts SET
        last_observation_id = ?,
        severity = ?,
        level = ?,
        breach_count = ?,
        min_value = ?,
        max_value = ?,
        last_breach_at = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `,
    ).run(
      obs.id,
      newSeverity,
      newLevel,
      newBreachCount,
      newMin,
      newMax,
      obs.observed_at,
      openAlert.id,
    );

    return db.prepare("SELECT * FROM alerts WHERE id = ?").get(openAlert.id);
  } else {
    const stmt = db.prepare(`
      INSERT INTO alerts (
        point_id, metric_id, first_observation_id, last_observation_id,
        severity, status, level, breach_count, min_value, max_value,
        first_breach_at, last_breach_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(
      obs.point_id,
      obs.metric_id,
      obs.id,
      obs.id,
      severity,
      ALERT_STATUS.OPEN,
      1,
      1,
      obs.value,
      obs.value,
      obs.observed_at,
      obs.observed_at,
    );
    return db
      .prepare("SELECT * FROM alerts WHERE id = ?")
      .get(info.lastInsertRowid);
  }
}

function listObservations(params = {}) {
  const conditions = [];
  const args = [];

  if (params.point_id) {
    conditions.push("o.point_id = ?");
    args.push(params.point_id);
  }
  if (params.source_type_id) {
    conditions.push("o.source_type_id = ?");
    args.push(params.source_type_id);
  }
  if (params.metric_id) {
    conditions.push("o.metric_id = ?");
    args.push(params.metric_id);
  }
  if (params.start_time) {
    conditions.push("o.observed_at >= ?");
    args.push(params.start_time);
  }
  if (params.end_time) {
    conditions.push("o.observed_at <= ?");
    args.push(params.end_time);
  }

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const sql = `
    SELECT o.*, mp.code as point_code, mp.name as point_name,
           dst.type_code as source_code, dst.type_name as source_name,
           mt.metric_code, mt.metric_name, mt.unit
    FROM observations o
    JOIN monitoring_points mp ON mp.id = o.point_id
    JOIN data_source_types dst ON dst.id = o.source_type_id
    JOIN metric_types mt ON mt.id = o.metric_id
    ${where}
    ORDER BY o.observed_at DESC
    LIMIT ? OFFSET ?
  `;
  const limit = params.limit || 100;
  const offset = params.offset || 0;
  return db.prepare(sql).all(...args, limit, offset);
}

function listAlerts(params = {}) {
  const conditions = [];
  const args = [];

  if (params.point_id) {
    conditions.push("a.point_id = ?");
    args.push(params.point_id);
  }
  if (params.metric_id) {
    conditions.push("a.metric_id = ?");
    args.push(params.metric_id);
  }
  if (params.status) {
    conditions.push("a.status = ?");
    args.push(params.status);
  }
  if (params.severity) {
    conditions.push("a.severity = ?");
    args.push(params.severity);
  }

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const sql = `
    SELECT a.*, mp.code as point_code, mp.name as point_name,
           mt.metric_code, mt.metric_name, mt.unit
    FROM alerts a
    JOIN monitoring_points mp ON mp.id = a.point_id
    JOIN metric_types mt ON mt.id = a.metric_id
    ${where}
    ORDER BY a.updated_at DESC
    LIMIT ? OFFSET ?
  `;
  const limit = params.limit || 100;
  const offset = params.offset || 0;
  return db.prepare(sql).all(...args, limit, offset);
}

function getAlert(id) {
  const alert = db
    .prepare(
      `
    SELECT a.*, mp.code as point_code, mp.name as point_name,
           mt.metric_code, mt.metric_name, mt.unit
    FROM alerts a
    JOIN monitoring_points mp ON mp.id = a.point_id
    JOIN metric_types mt ON mt.id = a.metric_id
    WHERE a.id = ?
  `,
    )
    .get(id);
  if (!alert) return null;
  const disposals = db
    .prepare(
      "SELECT * FROM alert_disposals WHERE alert_id = ? ORDER BY created_at DESC",
    )
    .all(id);
  return { ...alert, disposals };
}

function claimAlert(id, operator) {
  const alert = db.prepare("SELECT * FROM alerts WHERE id = ?").get(id);
  if (!alert) return null;
  if (alert.status === ALERT_STATUS.CLOSED)
    return { error: "已关闭的告警无法认领" };

  db.prepare(
    `
    UPDATE alerts SET
      status = ?,
      claimed_by = ?,
      claimed_at = datetime('now'),
      updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(ALERT_STATUS.CLAIMED, operator, id);

  db.prepare(
    `
    INSERT INTO alert_disposals (alert_id, action, operator, note)
    VALUES (?, 'claim', ?, ?)
  `,
  ).run(id, operator, "告警认领");

  return getAlert(id);
}

function handleAlert(id, data) {
  const alert = db.prepare("SELECT * FROM alerts WHERE id = ?").get(id);
  if (!alert) return null;
  db.prepare(
    `
    UPDATE alerts SET
      status = ?,
      handler = ?,
      handled_at = datetime('now'),
      handle_result = ?,
      handle_note = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(
    ALERT_STATUS.HANDLING,
    data.handler || alert.handler,
    data.result || null,
    data.note || null,
    id,
  );

  db.prepare(
    `
    INSERT INTO alert_disposals (alert_id, action, operator, note, result_json)
    VALUES (?, 'handle', ?, ?, ?)
  `,
  ).run(
    id,
    data.handler || null,
    data.note || "标注处理结果",
    data.result ? JSON.stringify({ result: data.result }) : null,
  );

  return getAlert(id);
}

function closeAlert(id, data = {}) {
  const alert = db.prepare("SELECT * FROM alerts WHERE id = ?").get(id);
  if (!alert) return null;
  db.prepare(
    `
    UPDATE alerts SET
      status = ?,
      closed_at = datetime('now'),
      handle_result = COALESCE(?, handle_result),
      handle_note = COALESCE(?, handle_note),
      updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(ALERT_STATUS.CLOSED, data.result || null, data.note || null, id);

  db.prepare(
    `
    INSERT INTO alert_disposals (alert_id, action, operator, note, result_json)
    VALUES (?, 'close', ?, ?, ?)
  `,
  ).run(
    id,
    data.operator || null,
    data.note || "关闭告警",
    data.result ? JSON.stringify({ result: data.result }) : null,
  );

  return getAlert(id);
}

function getObservationSeries(params) {
  if (!params.point_id || !params.metric_id) return [];
  const conditions = ["point_id = ?", "metric_id = ?"];
  const args = [params.point_id, params.metric_id];

  if (params.start_time) {
    conditions.push("observed_at >= ?");
    args.push(params.start_time);
  }
  if (params.end_time) {
    conditions.push("observed_at <= ?");
    args.push(params.end_time);
  }

  const sql = `
    SELECT observed_at as time, value
    FROM observations
    WHERE ${conditions.join(" AND ")}
    ORDER BY observed_at ASC
  `;
  return db.prepare(sql).all(...args);
}

function getAlertStats(params = {}) {
  const conditions = [];
  const args = [];
  if (params.point_id) {
    conditions.push("a.point_id = ?");
    args.push(params.point_id);
  }
  if (params.start_time) {
    conditions.push("a.first_breach_at >= ?");
    args.push(params.start_time);
  }
  if (params.end_time) {
    conditions.push("a.first_breach_at <= ?");
    args.push(params.end_time);
  }
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

  return db
    .prepare(
      `
    SELECT
      a.point_id, mp.code as point_code, mp.name as point_name,
      a.metric_id, mt.metric_code, mt.metric_name,
      COUNT(*) as total_count,
      SUM(CASE WHEN a.severity = 'warning' THEN 1 ELSE 0 END) as warning_count,
      SUM(CASE WHEN a.severity = 'critical' THEN 1 ELSE 0 END) as critical_count,
      SUM(CASE WHEN a.status = 'open' THEN 1 ELSE 0 END) as open_count,
      SUM(CASE WHEN a.status = 'closed' THEN 1 ELSE 0 END) as closed_count
    FROM alerts a
    JOIN monitoring_points mp ON mp.id = a.point_id
    JOIN metric_types mt ON mt.id = a.metric_id
    ${where}
    GROUP BY a.point_id, a.metric_id
    ORDER BY total_count DESC
  `,
    )
    .all(...args);
}

function listDataSourceTypes() {
  return db.prepare("SELECT * FROM data_source_types").all();
}

function listMetricTypes() {
  return db
    .prepare(
      `
    SELECT mt.*, dst.type_code as source_code, dst.type_name as source_name
    FROM metric_types mt
    JOIN data_source_types dst ON dst.id = mt.source_type_id
  `,
    )
    .all();
}

function listAlertsWithWorkOrder(params = {}) {
  const conditions = [];
  const args = [];

  if (params.point_id) {
    conditions.push("a.point_id = ?");
    args.push(params.point_id);
  }
  if (params.metric_id) {
    conditions.push("a.metric_id = ?");
    args.push(params.metric_id);
  }
  if (params.status) {
    conditions.push("a.status = ?");
    args.push(params.status);
  }
  if (params.severity) {
    conditions.push("a.severity = ?");
    args.push(params.severity);
  }

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const sql = `
    SELECT a.*, mp.code as point_code, mp.name as point_name,
           mt.metric_code, mt.metric_name, mt.unit,
           wo.id as work_order_id, wo.status as wo_status, wo.assignee as wo_assignee,
           wo.deadline as wo_deadline, wo.escalation_level as wo_escalation_level
    FROM alerts a
    JOIN monitoring_points mp ON mp.id = a.point_id
    JOIN metric_types mt ON mt.id = a.metric_id
    LEFT JOIN work_orders wo ON wo.alert_id = a.id
    ${where}
    ORDER BY a.updated_at DESC
    LIMIT ? OFFSET ?
  `;
  const limit = params.limit || 100;
  const offset = params.offset || 0;
  return db.prepare(sql).all(...args, limit, offset);
}

function dispatchAlert(alertId, data) {
  const alert = db.prepare("SELECT * FROM alerts WHERE id = ?").get(alertId);
  if (!alert) return { error: "告警不存在" };
  if (alert.status === ALERT_STATUS.CLOSED)
    return { error: "已关闭的告警无法派单" };

  const existing = db
    .prepare("SELECT * FROM work_orders WHERE alert_id = ?")
    .get(alertId);
  if (existing) return { error: "该告警已有工单" };

  if (!data.assignee) return { error: "责任人不能为空" };
  if (!data.deadline_hours && !data.deadline)
    return { error: "处置时限不能为空" };

  let deadline;
  if (data.deadline) {
    deadline = data.deadline;
  } else {
    const hours = Number(data.deadline_hours) || 4;
    deadline = new Date(Date.now() + hours * 3600 * 1000)
      .toISOString()
      .replace("T", " ")
      .substring(0, 19);
  }

  const escalationRule = db
    .prepare(
      "SELECT * FROM escalation_rules WHERE level = 1 AND enabled = 1 ORDER BY timeout_hours ASC LIMIT 1",
    )
    .get();

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `
      INSERT INTO work_orders (alert_id, assignee, status, deadline, escalation_level, escalation_rule_id, created_by, note)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?)
    `,
      )
      .run(
        alertId,
        data.assignee,
        WORK_ORDER_STATUS.PENDING,
        deadline,
        escalationRule ? escalationRule.id : null,
        data.created_by || null,
        data.note || null,
      );
    const woId = info.lastInsertRowid;

    db.prepare(
      `
      INSERT INTO work_order_logs (work_order_id, action, operator, note)
      VALUES (?, 'created', ?, ?)
    `,
    ).run(
      woId,
      data.created_by || "system",
      "工单创建，指派给 " + data.assignee + "，截止时间 " + deadline,
    );

    db.prepare(
      `
      UPDATE alerts SET status = ?, claimed_by = ?, claimed_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `,
    ).run(ALERT_STATUS.CLAIMED, data.assignee, alertId);

    db.prepare(
      `
      INSERT INTO alert_disposals (alert_id, action, operator, note)
      VALUES (?, 'dispatch', ?, ?)
    `,
    ).run(
      alertId,
      data.created_by || "system",
      "派单给 " + data.assignee + "，截止 " + deadline,
    );

    return getWorkOrder(woId);
  });

  return tx();
}

function listWorkOrders(params = {}) {
  const conditions = [];
  const args = [];

  if (params.status) {
    conditions.push("wo.status = ?");
    args.push(params.status);
  }
  if (params.assignee) {
    conditions.push("wo.assignee = ?");
    args.push(params.assignee);
  }
  if (params.overdue === "true" || params.overdue === "1") {
    conditions.push("wo.deadline < datetime('now')");
    conditions.push("wo.status NOT IN ('completed')");
  }

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const sql = `
    SELECT wo.*, a.severity as alert_severity, a.point_id, a.metric_id,
           mp.code as point_code, mp.name as point_name,
           mt.metric_code, mt.metric_name, mt.unit,
           CASE WHEN wo.deadline < datetime('now') AND wo.status NOT IN ('completed') THEN 1 ELSE 0 END as is_overdue
    FROM work_orders wo
    JOIN alerts a ON a.id = wo.alert_id
    JOIN monitoring_points mp ON mp.id = a.point_id
    JOIN metric_types mt ON mt.id = a.metric_id
    ${where}
    ORDER BY wo.updated_at DESC
    LIMIT ? OFFSET ?
  `;
  const limit = params.limit || 100;
  const offset = params.offset || 0;
  return db.prepare(sql).all(...args, limit, offset);
}

function getWorkOrder(id) {
  const wo = db
    .prepare(
      `
    SELECT wo.*, a.severity as alert_severity, a.point_id, a.metric_id,
           a.status as alert_status, a.breach_count, a.min_value, a.max_value,
           a.first_breach_at, a.last_breach_at,
           mp.code as point_code, mp.name as point_name,
           mt.metric_code, mt.metric_name, mt.unit,
           CASE WHEN wo.deadline < datetime('now') AND wo.status NOT IN ('completed') THEN 1 ELSE 0 END as is_overdue
    FROM work_orders wo
    JOIN alerts a ON a.id = wo.alert_id
    JOIN monitoring_points mp ON mp.id = a.point_id
    JOIN metric_types mt ON mt.id = a.metric_id
    WHERE wo.id = ?
  `,
    )
    .get(id);
  if (!wo) return null;
  const logs = db
    .prepare(
      "SELECT * FROM work_order_logs WHERE work_order_id = ? ORDER BY created_at ASC",
    )
    .all(id);
  return { ...wo, logs };
}

function acceptWorkOrder(id, data) {
  const wo = db.prepare("SELECT * FROM work_orders WHERE id = ?").get(id);
  if (!wo) return { error: "工单不存在" };
  if (wo.status !== WORK_ORDER_STATUS.PENDING)
    return { error: "只有待处理工单可以接单" };

  db.prepare(
    `
    UPDATE work_orders SET status = ?, accepted_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(WORK_ORDER_STATUS.ACCEPTED, id);

  db.prepare(
    `
    INSERT INTO work_order_logs (work_order_id, action, operator, note)
    VALUES (?, 'accepted', ?, ?)
  `,
  ).run(id, data.operator || wo.assignee, data.note || "已接单");

  db.prepare(
    `
    UPDATE alerts SET status = ?, handler = ?, handled_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(ALERT_STATUS.HANDLING, wo.assignee, wo.alert_id);

  return getWorkOrder(id);
}

function processWorkOrder(id, data) {
  const wo = db.prepare("SELECT * FROM work_orders WHERE id = ?").get(id);
  if (!wo) return { error: "工单不存在" };
  if (
    wo.status !== WORK_ORDER_STATUS.ACCEPTED &&
    wo.status !== WORK_ORDER_STATUS.PROCESSING
  ) {
    return { error: "当前状态无法提交处置记录" };
  }

  db.prepare(
    `
    UPDATE work_orders SET status = ?, note = COALESCE(?, note), updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(WORK_ORDER_STATUS.PROCESSING, data.note || null, id);

  db.prepare(
    `
    INSERT INTO work_order_logs (work_order_id, action, operator, note)
    VALUES (?, 'processed', ?, ?)
  `,
  ).run(id, data.operator || wo.assignee, data.note || "处置记录更新");

  return getWorkOrder(id);
}

function completeWorkOrder(id, data) {
  const wo = db.prepare("SELECT * FROM work_orders WHERE id = ?").get(id);
  if (!wo) return { error: "工单不存在" };
  if (
    wo.status !== WORK_ORDER_STATUS.ACCEPTED &&
    wo.status !== WORK_ORDER_STATUS.PROCESSING &&
    wo.status !== WORK_ORDER_STATUS.ESCALATED
  ) {
    return { error: "当前状态无法完成工单" };
  }

  db.prepare(
    `
    UPDATE work_orders SET status = ?, result = ?, note = COALESCE(?, note), completed_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(
    WORK_ORDER_STATUS.COMPLETED,
    data.result || null,
    data.note || null,
    id,
  );

  db.prepare(
    `
    INSERT INTO work_order_logs (work_order_id, action, operator, note)
    VALUES (?, 'completed', ?, ?)
  `,
  ).run(id, data.operator || wo.assignee, data.note || "工单完成");

  closeAlert(wo.alert_id, {
    operator: data.operator || wo.assignee,
    result: data.result || "工单处置完成",
    note: data.note || null,
  });

  return getWorkOrder(id);
}

function extendWorkOrder(id, data) {
  const wo = db.prepare("SELECT * FROM work_orders WHERE id = ?").get(id);
  if (!wo) return { error: "工单不存在" };
  if (wo.status === WORK_ORDER_STATUS.COMPLETED)
    return { error: "已完成的工单无法延期" };

  const extendHours = Number(data.extend_hours) || 4;
  const newDeadline = new Date(
    new Date(wo.deadline).getTime() + extendHours * 3600 * 1000,
  )
    .toISOString()
    .replace("T", " ")
    .substring(0, 19);

  db.prepare(
    `
    UPDATE work_orders SET deadline = ?, note = COALESCE(?, note), updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(newDeadline, data.note || null, id);

  db.prepare(
    `
    INSERT INTO work_order_logs (work_order_id, action, operator, note)
    VALUES (?, 'extended', ?, ?)
  `,
  ).run(
    id,
    data.operator || wo.assignee,
    "延期 " +
      extendHours +
      " 小时，新截止时间 " +
      newDeadline +
      (data.note ? "，原因：" + data.note : ""),
  );

  return getWorkOrder(id);
}

function escalateWorkOrder(id, data) {
  const wo = db.prepare("SELECT * FROM work_orders WHERE id = ?").get(id);
  if (!wo) return { error: "工单不存在" };
  if (wo.status === WORK_ORDER_STATUS.COMPLETED)
    return { error: "已完成的工单无法升级" };

  const newLevel = (wo.escalation_level || 0) + 1;
  const nextRule = db
    .prepare("SELECT * FROM escalation_rules WHERE level = ? AND enabled = 1")
    .get(newLevel);

  const isAuto = data && data.auto;

  db.prepare(
    `
    UPDATE work_orders SET escalation_level = ?, status = ?, escalated_at = datetime('now'),
      escalation_rule_id = ?, note = COALESCE(?, note), updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(
    newLevel,
    WORK_ORDER_STATUS.ESCALATED,
    nextRule ? nextRule.id : wo.escalation_rule_id,
    data && data.note ? data.note : null,
    id,
  );

  db.prepare(
    `
    INSERT INTO work_order_logs (work_order_id, action, operator, note)
    VALUES (?, ?, ?, ?)
  `,
  ).run(
    id,
    isAuto ? "auto_escalated" : "escalated",
    (data && data.operator) || "system",
    "升级至第 " +
      newLevel +
      " 级" +
      (nextRule ? "（" + nextRule.name + "）" : "") +
      (data && data.note ? "，原因：" + data.note : ""),
  );

  return getWorkOrder(id);
}

function checkAndEscalateOverdue() {
  const overdueOrders = db
    .prepare(
      `
    SELECT wo.* FROM work_orders wo
    WHERE wo.status NOT IN ('completed')
    AND wo.deadline < datetime('now')
  `,
    )
    .all();

  const escalated = [];
  for (const wo of overdueOrders) {
    const nextLevel = (wo.escalation_level || 0) + 1;
    const currentRule = db
      .prepare("SELECT * FROM escalation_rules WHERE level = ? AND enabled = 1")
      .get(nextLevel);

    if (currentRule) {
      const deadlineDate = new Date(wo.deadline);
      const overdueHours =
        (Date.now() - deadlineDate.getTime()) / (3600 * 1000);

      let shouldEscalate = false;
      if (wo.escalation_level === 0 && overdueHours >= 0) {
        shouldEscalate = true;
      } else {
        const prevRule = db
          .prepare(
            "SELECT * FROM escalation_rules WHERE level = ? AND enabled = 1",
          )
          .get(wo.escalation_level);
        if (prevRule && overdueHours >= prevRule.timeout_hours) {
          shouldEscalate = true;
        }
      }

      if (shouldEscalate && wo.escalation_level < currentRule.level) {
        const result = escalateWorkOrder(wo.id, {
          auto: true,
          note: "超时自动升级",
        });
        if (!result.error) escalated.push(result);
      }
    }
  }

  return {
    checked: overdueOrders.length,
    escalated: escalated.length,
    details: escalated,
  };
}

function getDisposalStatsByAssignee(params = {}) {
  const conditions = [];
  const args = [];

  if (params.start_time) {
    conditions.push("wo.created_at >= ?");
    args.push(params.start_time);
  }
  if (params.end_time) {
    conditions.push("wo.created_at <= ?");
    args.push(params.end_time);
  }

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

  return db
    .prepare(
      `
    SELECT
      wo.assignee,
      COUNT(*) as total_orders,
      SUM(CASE WHEN wo.status = 'completed' THEN 1 ELSE 0 END) as completed_orders,
      SUM(CASE WHEN wo.deadline < datetime('now') AND wo.status NOT IN ('completed') THEN 1 ELSE 0 END) as overdue_orders,
      SUM(CASE WHEN wo.status = 'escalated' THEN 1 ELSE 0 END) as escalated_orders,
      ROUND(AVG(CASE WHEN wo.accepted_at IS NOT NULL THEN (julianday(wo.accepted_at) - julianday(wo.created_at)) * 1440 END), 1) as avg_response_minutes,
      ROUND(AVG(CASE WHEN wo.completed_at IS NOT NULL THEN (julianday(wo.completed_at) - julianday(wo.created_at)) * 1440 END), 1) as avg_completion_minutes,
      ROUND(SUM(CASE WHEN wo.status = 'completed' THEN 1 ELSE 0 END) * 100.0 / COUNT(*), 1) as completion_rate,
      ROUND(SUM(CASE WHEN wo.deadline < datetime('now') AND wo.status NOT IN ('completed') THEN 1 ELSE 0 END) * 100.0 / COUNT(*), 1) as overdue_rate
    FROM work_orders wo
    ${where}
    GROUP BY wo.assignee
    ORDER BY avg_completion_minutes ASC
  `,
    )
    .all(...args);
}

function getDisposalStatsByPoint(params = {}) {
  const conditions = [];
  const args = [];

  if (params.start_time) {
    conditions.push("wo.created_at >= ?");
    args.push(params.start_time);
  }
  if (params.end_time) {
    conditions.push("wo.created_at <= ?");
    args.push(params.end_time);
  }

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

  return db
    .prepare(
      `
    SELECT
      a.point_id, mp.code as point_code, mp.name as point_name,
      COUNT(DISTINCT a.id) as total_alerts,
      COUNT(wo.id) as total_orders,
      SUM(CASE WHEN wo.status = 'completed' THEN 1 ELSE 0 END) as completed_orders,
      SUM(CASE WHEN wo.deadline < datetime('now') AND wo.status NOT IN ('completed') THEN 1 ELSE 0 END) as overdue_orders,
      ROUND(AVG(CASE WHEN wo.completed_at IS NOT NULL THEN (julianday(wo.completed_at) - julianday(wo.created_at)) * 1440 END), 1) as avg_completion_minutes,
      ROUND(SUM(CASE WHEN wo.deadline < datetime('now') AND wo.status NOT IN ('completed') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(wo.id), 0), 1) as overdue_rate
    FROM alerts a
    JOIN monitoring_points mp ON mp.id = a.point_id
    LEFT JOIN work_orders wo ON wo.alert_id = a.id
    ${where}
    GROUP BY a.point_id
    ORDER BY avg_completion_minutes ASC
  `,
    )
    .all(...args);
}

function getDisposalTrend(params = {}) {
  const days = params.days || 14;

  return db
    .prepare(
      `
    SELECT
      DATE(wo.created_at) as date,
      ROUND(AVG(CASE WHEN wo.accepted_at IS NOT NULL THEN (julianday(wo.accepted_at) - julianday(wo.created_at)) * 1440 END), 1) as avg_response_minutes,
      ROUND(AVG(CASE WHEN wo.completed_at IS NOT NULL THEN (julianday(wo.completed_at) - julianday(wo.created_at)) * 1440 END), 1) as avg_completion_minutes,
      ROUND(SUM(CASE WHEN wo.status = 'completed' THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) as completion_rate,
      ROUND(SUM(CASE WHEN wo.deadline < datetime('now') AND wo.status NOT IN ('completed') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) as overdue_rate
    FROM work_orders wo
    WHERE wo.created_at >= DATE('now', '-' || ? || ' days')
    GROUP BY DATE(wo.created_at)
    ORDER BY date ASC
  `,
    )
    .all(days);
}

function listEscalationRules() {
  return db.prepare("SELECT * FROM escalation_rules ORDER BY level ASC").all();
}

function getWorkOrderStats() {
  const total = db.prepare("SELECT COUNT(*) as cnt FROM work_orders").get().cnt;
  const pending = db
    .prepare("SELECT COUNT(*) as cnt FROM work_orders WHERE status = 'pending'")
    .get().cnt;
  const processing = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM work_orders WHERE status IN ('accepted', 'processing')",
    )
    .get().cnt;
  const completed = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM work_orders WHERE status = 'completed'",
    )
    .get().cnt;
  const escalated = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM work_orders WHERE status = 'escalated'",
    )
    .get().cnt;
  const overdue = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM work_orders WHERE deadline < datetime('now') AND status NOT IN ('completed')",
    )
    .get().cnt;
  const avgCompletion = db
    .prepare(
      `
    SELECT ROUND(AVG((julianday(completed_at) - julianday(created_at)) * 1440), 1) as val
    FROM work_orders WHERE completed_at IS NOT NULL
  `,
    )
    .get().val;

  return {
    total,
    pending,
    processing,
    completed,
    escalated,
    overdue,
    avg_completion_minutes: avgCompletion || 0,
  };
}

module.exports = {
  SEVERITY,
  ALERT_STATUS,
  WORK_ORDER_STATUS,
  ensureBaseData,
  validateSourceMetricMatch,
  validatePointSourceBinding,
  validateObservationData,
  getDataSourceByCode,
  getMetricByCode,
  listPoints,
  getPoint,
  createPoint,
  updatePoint,
  deletePoint,
  getAlertRule,
  createAlertRule,
  listAlertRules,
  insertObservation,
  listObservations,
  listAlerts,
  listAlertsWithWorkOrder,
  getAlert,
  claimAlert,
  handleAlert,
  closeAlert,
  getObservationSeries,
  getAlertStats,
  listDataSourceTypes,
  listMetricTypes,
  dispatchAlert,
  listWorkOrders,
  getWorkOrder,
  acceptWorkOrder,
  processWorkOrder,
  completeWorkOrder,
  extendWorkOrder,
  escalateWorkOrder,
  checkAndEscalateOverdue,
  getDisposalStatsByAssignee,
  getDisposalStatsByPoint,
  getDisposalTrend,
  listEscalationRules,
  getWorkOrderStats,
};
