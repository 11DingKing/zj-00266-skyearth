const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'monitoring.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initTables() {
  const sql = `
    CREATE TABLE IF NOT EXISTS monitoring_points (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      latitude REAL,
      longitude REAL,
      ecosystem_type TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS data_source_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type_code TEXT UNIQUE NOT NULL,
      type_name TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS point_data_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      point_id INTEGER NOT NULL,
      source_type_id INTEGER NOT NULL,
      device_id TEXT,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (point_id) REFERENCES monitoring_points(id) ON DELETE CASCADE,
      FOREIGN KEY (source_type_id) REFERENCES data_source_types(id) ON DELETE CASCADE,
      UNIQUE (point_id, source_type_id)
    );

    CREATE TABLE IF NOT EXISTS metric_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      metric_code TEXT UNIQUE NOT NULL,
      metric_name TEXT NOT NULL,
      unit TEXT,
      source_type_id INTEGER NOT NULL,
      description TEXT,
      FOREIGN KEY (source_type_id) REFERENCES data_source_types(id)
    );

    CREATE TABLE IF NOT EXISTS observations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      point_id INTEGER NOT NULL,
      source_type_id INTEGER NOT NULL,
      metric_id INTEGER NOT NULL,
      value REAL NOT NULL,
      observed_at TEXT NOT NULL,
      received_at TEXT DEFAULT (datetime('now')),
      extra_json TEXT,
      FOREIGN KEY (point_id) REFERENCES monitoring_points(id) ON DELETE CASCADE,
      FOREIGN KEY (source_type_id) REFERENCES data_source_types(id),
      FOREIGN KEY (metric_id) REFERENCES metric_types(id)
    );
    CREATE INDEX IF NOT EXISTS idx_obs_point_metric_time ON observations(point_id, metric_id, observed_at);
    CREATE INDEX IF NOT EXISTS idx_obs_time ON observations(observed_at);

    CREATE TABLE IF NOT EXISTS alert_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      metric_id INTEGER NOT NULL,
      min_normal REAL,
      max_normal REAL,
      warn_threshold REAL,
      critical_threshold REAL,
      enabled INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (metric_id) REFERENCES metric_types(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      point_id INTEGER NOT NULL,
      metric_id INTEGER NOT NULL,
      first_observation_id INTEGER,
      last_observation_id INTEGER,
      severity TEXT NOT NULL,
      status TEXT DEFAULT 'open',
      level INTEGER DEFAULT 1,
      breach_count INTEGER DEFAULT 1,
      min_value REAL,
      max_value REAL,
      first_breach_at TEXT NOT NULL,
      last_breach_at TEXT NOT NULL,
      claimed_by TEXT,
      claimed_at TEXT,
      handler TEXT,
      handled_at TEXT,
      handle_result TEXT,
      handle_note TEXT,
      closed_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (point_id) REFERENCES monitoring_points(id),
      FOREIGN KEY (metric_id) REFERENCES metric_types(id)
    );
    CREATE INDEX IF NOT EXISTS idx_alerts_point_metric_status ON alerts(point_id, metric_id, status);

    CREATE TABLE IF NOT EXISTS alert_disposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alert_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      operator TEXT,
      note TEXT,
      result_json TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (alert_id) REFERENCES alerts(id) ON DELETE CASCADE
    );
  `;
  db.exec(sql);
}

initTables();

module.exports = db;
