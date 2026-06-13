const db = require("./db");

function buildWhere(filters, fieldMap, tablePrefix = "") {
  const conditions = [];
  const args = [];

  for (const [paramKey, filter] of Object.entries(filters)) {
    if (filter.value === undefined || filter.value === null || filter.value === "") {
      continue;
    }

    const field = filter.field || fieldMap?.[paramKey] || paramKey;
    const prefixedField = tablePrefix ? `${tablePrefix}.${field}` : field;
    const op = filter.op || "=";

    if (op === "IN") {
      const placeholders = filter.value.map(() => "?").join(", ");
      conditions.push(`${prefixedField} IN (${placeholders})`);
      args.push(...filter.value);
    } else if (op === "BETWEEN") {
      conditions.push(`${prefixedField} BETWEEN ? AND ?`);
      args.push(filter.value[0], filter.value[1]);
    } else if (op === "RAW") {
      conditions.push(filter.sql);
      if (filter.args) args.push(...filter.args);
    } else {
      conditions.push(`${prefixedField} ${op} ?`);
      args.push(filter.value);
    }
  }

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  return { where, args };
}

function buildQueryFilters(params, config) {
  const filters = {};
  for (const [key, fieldConfig] of Object.entries(config)) {
    if (params[key] !== undefined && params[key] !== null && params[key] !== "") {
      filters[key] = {
        field: fieldConfig.field || key,
        op: fieldConfig.op || "=",
        value: params[key],
        sql: fieldConfig.sql,
        args: fieldConfig.args,
      };
    }
  }
  return filters;
}

function execListQuery(baseSelect, baseFrom, params, options = {}) {
  const {
    filterConfig = {},
    defaultLimit = 100,
    defaultOffset = 0,
    orderBy = "",
    tablePrefix = "",
  } = options;

  const filters = buildQueryFilters(params, filterConfig);
  const { where, args } = buildWhere(filters, null, tablePrefix);

  const limit = params.limit || defaultLimit;
  const offset = params.offset || defaultOffset;

  const orderClause = orderBy ? `ORDER BY ${orderBy}` : "";
  const sql = `
    ${baseSelect}
    ${baseFrom}
    ${where}
    ${orderClause}
    LIMIT ? OFFSET ?
  `;

  return db.prepare(sql).all(...args, limit, offset);
}

function execStatsQuery(selectFields, baseFrom, params, options = {}) {
  const {
    filterConfig = {},
    groupBy = "",
    orderBy = "",
    tablePrefix = "",
  } = options;

  const filters = buildQueryFilters(params, filterConfig);
  const { where, args } = buildWhere(filters, null, tablePrefix);

  const groupClause = groupBy ? `GROUP BY ${groupBy}` : "";
  const orderClause = orderBy ? `ORDER BY ${orderBy}` : "";

  const sql = `
    SELECT ${selectFields}
    ${baseFrom}
    ${where}
    ${groupClause}
    ${orderClause}
  `;

  return db.prepare(sql).all(...args);
}

const OBSERVATION_FILTERS = {
  point_id: { field: "point_id", op: "=" },
  source_type_id: { field: "source_type_id", op: "=" },
  metric_id: { field: "metric_id", op: "=" },
  start_time: { field: "observed_at", op: ">=" },
  end_time: { field: "observed_at", op: "<=" },
};

const ALERT_FILTERS = {
  point_id: { field: "point_id", op: "=" },
  metric_id: { field: "metric_id", op: "=" },
  status: { field: "status", op: "=" },
  severity: { field: "severity", op: "=" },
};

const ALERT_STATS_FILTERS = {
  point_id: { field: "point_id", op: "=" },
  start_time: { field: "first_breach_at", op: ">=" },
  end_time: { field: "first_breach_at", op: "<=" },
};

const WORK_ORDER_FILTERS = {
  status: { field: "status", op: "=" },
  assignee: { field: "assignee", op: "=" },
};

const DISPOSAL_STATS_FILTERS = {
  start_time: { field: "created_at", op: ">=" },
  end_time: { field: "created_at", op: "<=" },
};

const OBSERVATION_SERIES_FILTERS = {
  point_id: { field: "point_id", op: "=" },
  metric_id: { field: "metric_id", op: "=" },
  start_time: { field: "observed_at", op: ">=" },
  end_time: { field: "observed_at", op: "<=" },
};

module.exports = {
  buildWhere,
  buildQueryFilters,
  execListQuery,
  execStatsQuery,
  OBSERVATION_FILTERS,
  ALERT_FILTERS,
  ALERT_STATS_FILTERS,
  WORK_ORDER_FILTERS,
  DISPOSAL_STATS_FILTERS,
  OBSERVATION_SERIES_FILTERS,
};
