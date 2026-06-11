const db = require('./db');

const SEVERITY = {
  NORMAL: 'normal',
  WARNING: 'warning',
  CRITICAL: 'critical'
};

const ALERT_STATUS = {
  OPEN: 'open',
  CLAIMED: 'claimed',
  HANDLING: 'handling',
  CLOSED: 'closed'
};

function createDataSources() {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM data_source_types').get().cnt;
  if (existing > 0) return;
  const insert = db.prepare(
    'INSERT INTO data_source_types (type_code, type_name, description) VALUES (?, ?, ?)'
  );
  const tx = db.transaction(() => {
    insert.run('satellite', '卫星遥感', '卫星反演数据');
    insert.run('drone', '无人机航测', '无人机航拍数据');
    insert.run('ground_sensor', '地面传感器', '地面墒情与气象站');
  });
  tx();
}

function ensureMetricTypes() {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM metric_types').get().cnt;
  if (existing > 0) return;
  const sources = db.prepare('SELECT id, type_code FROM data_source_types').all();
  const sourceMap = {};
  sources.forEach(s => { sourceMap[s.type_code] = s.id; });

  const insert = db.prepare(
    'INSERT INTO metric_types (metric_code, metric_name, unit, source_type_id, description) VALUES (?, ?, ?, ?, ?)'
  );
  const tx = db.transaction(() => {
    insert.run('ndvi', '植被指数 NDVI', null, sourceMap.satellite, '归一化植被指数');
    insert.run('coverage', '植被覆盖度', '%', sourceMap.drone, '植被覆盖度百分比');
    insert.run('soil_moisture', '土壤墒情', '%', sourceMap.ground_sensor, '土壤体积含水量');
    insert.run('air_temp', '气温', '°C', sourceMap.ground_sensor, '近地面空气温度');
    insert.run('air_humidity', '空气湿度', '%', sourceMap.ground_sensor, '近地面空气相对湿度');
    insert.run('rainfall', '降雨量', 'mm', sourceMap.ground_sensor, '累计降雨量');
  });
  tx();
}

function ensureBaseData() {
  createDataSources();
  ensureMetricTypes();
}

ensureBaseData();

function getDataSourceByCode(code) {
  return db.prepare('SELECT * FROM data_source_types WHERE type_code = ?').get(code);
}

function getMetricByCode(code) {
  return db.prepare('SELECT * FROM metric_types WHERE metric_code = ?').get(code);
}

function listPoints() {
  const points = db.prepare('SELECT * FROM monitoring_points ORDER BY created_at DESC').all();
  return points.map(p => {
    const sources = db.prepare(`
      SELECT pds.*, dst.type_code, dst.type_name
      FROM point_data_sources pds
      JOIN data_source_types dst ON dst.id = pds.source_type_id
      WHERE pds.point_id = ?
    `).all(p.id);
    return { ...p, data_sources: sources };
  });
}

function getPoint(id) {
  const point = db.prepare('SELECT * FROM monitoring_points WHERE id = ?').get(id);
  if (!point) return null;
  const sources = db.prepare(`
    SELECT pds.*, dst.type_code, dst.type_name
    FROM point_data_sources pds
    JOIN data_source_types dst ON dst.id = pds.source_type_id
    WHERE pds.point_id = ?
  `).all(id);
  return { ...point, data_sources: sources };
}

function createPoint(data) {
  const stmt = db.prepare(`
    INSERT INTO monitoring_points (code, name, description, latitude, longitude, ecosystem_type)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    data.code, data.name, data.description || null,
    data.latitude || null, data.longitude || null,
    data.ecosystem_type || null
  );
  const pointId = info.lastInsertRowid;

  if (data.data_sources && Array.isArray(data.data_sources)) {
    const linkStmt = db.prepare(`
      INSERT OR IGNORE INTO point_data_sources (point_id, source_type_id, device_id, status)
      VALUES (?, ?, ?, ?)
    `);
    data.data_sources.forEach(ds => {
      linkStmt.run(pointId, ds.source_type_id, ds.device_id || null, ds.status || 'active');
    });
  }
  return getPoint(pointId);
}

function updatePoint(id, data) {
  const point = db.prepare('SELECT * FROM monitoring_points WHERE id = ?').get(id);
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
    data.ecosystem_type !== undefined ? data.ecosystem_type : point.ecosystem_type,
    id
  );
  return getPoint(id);
}

function deletePoint(id) {
  return db.prepare('DELETE FROM monitoring_points WHERE id = ?').run(id);
}

function getAlertRule(metricId) {
  return db.prepare('SELECT * FROM alert_rules WHERE metric_id = ? AND enabled = 1').get(metricId);
}

function createAlertRule(rule) {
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
    rule.enabled !== undefined ? (rule.enabled ? 1 : 0) : 1
  );
}

function listAlertRules() {
  return db.prepare(`
    SELECT ar.*, mt.metric_code, mt.metric_name, mt.unit
    FROM alert_rules ar
    JOIN metric_types mt ON mt.id = ar.metric_id
  `).all();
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
  const stmt = db.prepare(`
    INSERT INTO observations (point_id, source_type_id, metric_id, value, observed_at, extra_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    data.point_id, data.source_type_id, data.metric_id,
    data.value, data.observed_at,
    data.extra_json ? JSON.stringify(data.extra_json) : null
  );
  const obsId = info.lastInsertRowid;
  processAlertForObservation({ ...data, id: obsId });
  return db.prepare('SELECT * FROM observations WHERE id = ?').get(obsId);
}

function processAlertForObservation(obs) {
  const rule = getAlertRule(obs.metric_id);
  if (!rule) return null;

  const { severity, breachRatio } = evaluateBreach(obs.value, rule);
  if (severity === SEVERITY.NORMAL) return null;

  const openAlert = db.prepare(`
    SELECT * FROM alerts
    WHERE point_id = ? AND metric_id = ? AND status IN ('open', 'claimed', 'handling')
    ORDER BY id DESC LIMIT 1
  `).get(obs.point_id, obs.metric_id);

  if (openAlert) {
    const newBreachCount = openAlert.breach_count + 1;
    const newLevel = Math.min(5, 1 + Math.floor(newBreachCount / 3));
    const newMin = Math.min(openAlert.min_value, obs.value);
    const newMax = Math.max(openAlert.max_value, obs.value);
    const newSeverity = (severity === SEVERITY.CRITICAL || openAlert.severity === SEVERITY.CRITICAL)
      ? SEVERITY.CRITICAL
      : severity;

    db.prepare(`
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
    `).run(obs.id, newSeverity, newLevel, newBreachCount, newMin, newMax, obs.observed_at, openAlert.id);

    return db.prepare('SELECT * FROM alerts WHERE id = ?').get(openAlert.id);
  } else {
    const stmt = db.prepare(`
      INSERT INTO alerts (
        point_id, metric_id, first_observation_id, last_observation_id,
        severity, status, level, breach_count, min_value, max_value,
        first_breach_at, last_breach_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(
      obs.point_id, obs.metric_id, obs.id, obs.id,
      severity, ALERT_STATUS.OPEN, 1, 1,
      obs.value, obs.value,
      obs.observed_at, obs.observed_at
    );
    return db.prepare('SELECT * FROM alerts WHERE id = ?').get(info.lastInsertRowid);
  }
}

function listObservations(params = {}) {
  const conditions = [];
  const args = [];

  if (params.point_id) { conditions.push('o.point_id = ?'); args.push(params.point_id); }
  if (params.source_type_id) { conditions.push('o.source_type_id = ?'); args.push(params.source_type_id); }
  if (params.metric_id) { conditions.push('o.metric_id = ?'); args.push(params.metric_id); }
  if (params.start_time) { conditions.push('o.observed_at >= ?'); args.push(params.start_time); }
  if (params.end_time) { conditions.push('o.observed_at <= ?'); args.push(params.end_time); }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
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

  if (params.point_id) { conditions.push('a.point_id = ?'); args.push(params.point_id); }
  if (params.metric_id) { conditions.push('a.metric_id = ?'); args.push(params.metric_id); }
  if (params.status) { conditions.push('a.status = ?'); args.push(params.status); }
  if (params.severity) { conditions.push('a.severity = ?'); args.push(params.severity); }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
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
  const alert = db.prepare(`
    SELECT a.*, mp.code as point_code, mp.name as point_name,
           mt.metric_code, mt.metric_name, mt.unit
    FROM alerts a
    JOIN monitoring_points mp ON mp.id = a.point_id
    JOIN metric_types mt ON mt.id = a.metric_id
    WHERE a.id = ?
  `).get(id);
  if (!alert) return null;
  const disposals = db.prepare('SELECT * FROM alert_disposals WHERE alert_id = ? ORDER BY created_at DESC').all(id);
  return { ...alert, disposals };
}

function claimAlert(id, operator) {
  const alert = db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
  if (!alert) return null;
  if (alert.status === ALERT_STATUS.CLOSED) return { error: '已关闭的告警无法认领' };

  db.prepare(`
    UPDATE alerts SET
      status = ?,
      claimed_by = ?,
      claimed_at = datetime('now'),
      updated_at = datetime('now')
    WHERE id = ?
  `).run(ALERT_STATUS.CLAIMED, operator, id);

  db.prepare(`
    INSERT INTO alert_disposals (alert_id, action, operator, note)
    VALUES (?, 'claim', ?, ?)
  `).run(id, operator, '告警认领');

  return getAlert(id);
}

function handleAlert(id, data) {
  const alert = db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
  if (!alert) return null;
  db.prepare(`
    UPDATE alerts SET
      status = ?,
      handler = ?,
      handled_at = datetime('now'),
      handle_result = ?,
      handle_note = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(ALERT_STATUS.HANDLING, data.handler || alert.handler, data.result || null, data.note || null, id);

  db.prepare(`
    INSERT INTO alert_disposals (alert_id, action, operator, note, result_json)
    VALUES (?, 'handle', ?, ?, ?)
  `).run(id, data.handler || null, data.note || '标注处理结果', data.result ? JSON.stringify({ result: data.result }) : null);

  return getAlert(id);
}

function closeAlert(id, data = {}) {
  const alert = db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
  if (!alert) return null;
  db.prepare(`
    UPDATE alerts SET
      status = ?,
      closed_at = datetime('now'),
      handle_result = COALESCE(?, handle_result),
      handle_note = COALESCE(?, handle_note),
      updated_at = datetime('now')
    WHERE id = ?
  `).run(ALERT_STATUS.CLOSED, data.result || null, data.note || null, id);

  db.prepare(`
    INSERT INTO alert_disposals (alert_id, action, operator, note, result_json)
    VALUES (?, 'close', ?, ?, ?)
  `).run(id, data.operator || null, data.note || '关闭告警', data.result ? JSON.stringify({ result: data.result }) : null);

  return getAlert(id);
}

function getObservationSeries(params) {
  if (!params.point_id || !params.metric_id) return [];
  const conditions = ['point_id = ?', 'metric_id = ?'];
  const args = [params.point_id, params.metric_id];

  if (params.start_time) { conditions.push('observed_at >= ?'); args.push(params.start_time); }
  if (params.end_time) { conditions.push('observed_at <= ?'); args.push(params.end_time); }

  const sql = `
    SELECT observed_at as time, value
    FROM observations
    WHERE ${conditions.join(' AND ')}
    ORDER BY observed_at ASC
  `;
  return db.prepare(sql).all(...args);
}

function getAlertStats(params = {}) {
  const conditions = [];
  const args = [];
  if (params.point_id) { conditions.push('a.point_id = ?'); args.push(params.point_id); }
  if (params.start_time) { conditions.push('a.first_breach_at >= ?'); args.push(params.start_time); }
  if (params.end_time) { conditions.push('a.first_breach_at <= ?'); args.push(params.end_time); }
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

  return db.prepare(`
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
  `).all(...args);
}

function listDataSourceTypes() {
  return db.prepare('SELECT * FROM data_source_types').all();
}

function listMetricTypes() {
  return db.prepare(`
    SELECT mt.*, dst.type_code as source_code, dst.type_name as source_name
    FROM metric_types mt
    JOIN data_source_types dst ON dst.id = mt.source_type_id
  `).all();
}

module.exports = {
  SEVERITY,
  ALERT_STATUS,
  ensureBaseData,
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
  getAlert,
  claimAlert,
  handleAlert,
  closeAlert,
  getObservationSeries,
  getAlertStats,
  listDataSourceTypes,
  listMetricTypes
};
