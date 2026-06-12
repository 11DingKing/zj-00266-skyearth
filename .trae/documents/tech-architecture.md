## 1. 架构设计

```mermaid
graph TB
    subgraph "前端 React + Vite + Tailwind"
        A["告警列表页"] --> B["工单管理页"]
        B --> C["时效统计页"]
    end
    subgraph "后端 Express.js (已有)"
        D["告警模块 (已有)"]
        E["工单模块 (新增)"]
        F["时效统计模块 (新增)"]
        G["超时升级调度 (新增)"]
    end
    subgraph "数据层 SQLite"
        H["alerts (已有)"]
        I["work_orders (新增)"]
        J["work_order_logs (新增)"]
        K["escalation_rules (新增)"]
    end
    A --> D
    A --> E
    B --> E
    B --> G
    C --> F
    D --> H
    E --> I
    E --> J
    F --> I
    F --> H
    G --> I
    G --> K
```

## 2. 技术说明

- **前端**：React@18 + TypeScript + TailwindCSS@3 + Vite + Zustand + React Router
- **初始化工具**：vite-init (react-express-ts 模板)
- **后端**：Express@4 (已有，扩展新增路由和服务)
- **数据库**：SQLite (better-sqlite3，已有，扩展新增表)
- **图表库**：Recharts（前端统计图表）
- **图标**：lucide-react

## 3. 路由定义

| 路由 | 用途 |
|------|------|
| / | 首页重定向到告警列表 |
| /alerts | 告警列表页（含派单操作） |
| /work-orders | 工单列表页 |
| /work-orders/:id | 工单详情页 |
| /statistics | 处置时效统计页 |

## 4. API 定义

### 4.1 工单相关 API

```
POST   /api/alerts/:id/dispatch          派单：为告警创建工单
GET    /api/work-orders                   工单列表（支持筛选：status, assignee, point_id, overdue）
GET    /api/work-orders/:id               工单详情（含处置日志）
POST   /api/work-orders/:id/accept        接单
POST   /api/work-orders/:id/process       提交处置记录
POST   /api/work-orders/:id/complete      完成工单
POST   /api/work-orders/:id/extend        申请延期
POST   /api/work-orders/:id/escalate      手动升级
```

### 4.2 统计相关 API

```
GET    /api/stats/disposal-by-assignee    按责任人统计处置时效
GET    /api/stats/disposal-by-point       按监测点位统计处置时效
GET    /api/stats/disposal-trend          处置时效趋势（时间序列）
```

### 4.3 类型定义

```typescript
interface WorkOrder {
  id: number
  alert_id: number
  assignee: string
  status: 'pending' | 'accepted' | 'processing' | 'completed' | 'escalated'
  deadline: string
  escalation_level: number
  created_at: string
  accepted_at: string | null
  completed_at: string | null
  escalated_at: string | null
  result: string | null
  note: string | null
}

interface WorkOrderLog {
  id: number
  work_order_id: number
  action: 'created' | 'accepted' | 'processed' | 'completed' | 'escalated' | 'extended' | 'auto_escalated'
  operator: string
  note: string | null
  created_at: string
}

interface DisposalStatsByAssignee {
  assignee: string
  total_orders: number
  completed_orders: number
  overdue_orders: number
  escalated_orders: number
  avg_response_minutes: number
  avg_completion_minutes: number
  completion_rate: number
  overdue_rate: number
}

interface DisposalStatsByPoint {
  point_id: number
  point_code: string
  point_name: string
  total_alerts: number
  total_orders: number
  completed_orders: number
  overdue_orders: number
  avg_completion_minutes: number
  overdue_rate: number
}

interface DisposalTrend {
  date: string
  avg_response_minutes: number
  avg_completion_minutes: number
  completion_rate: number
  overdue_rate: number
}
```

## 5. 服务端架构图

```mermaid
graph LR
    "Controller (routes.js)" --> "Service (services.js)"
    "Service (services.js)" --> "Database (db.js)"
    "Service (services.js)" --> "Escalation Checker"
    "Escalation Checker" --> "Database (db.js)"
```

## 6. 数据模型

### 6.1 数据模型定义

```mermaid
erDiagram
    "alerts" ||--o| "work_orders" : "1:1"
    "work_orders" ||--o{ "work_order_logs" : "1:N"
    "monitoring_points" ||--o{ "alerts" : "1:N"
    "escalation_rules" ||--o{ "work_orders" : "reference"

    alerts {
        int id PK
        int point_id FK
        int metric_id FK
        string severity
        string status
        int level
        int breach_count
        real min_value
        real max_value
        string first_breach_at
        string last_breach_at
        string claimed_by
        string claimed_at
        string handler
        string handled_at
        string handle_result
        string handle_note
        string closed_at
        string created_at
        string updated_at
    }

    work_orders {
        int id PK
        int alert_id FK
        string assignee
        string status
        string deadline
        int escalation_level
        string escalation_rule_id
        string created_by
        string result
        string note
        string created_at
        string accepted_at
        string completed_at
        string escalated_at
        string updated_at
    }

    work_order_logs {
        int id PK
        int work_order_id FK
        string action
        string operator
        string note
        string created_at
    }

    escalation_rules {
        int id PK
        string name
        int level
        int timeout_hours
        string action_type
        string action_config
        int enabled
        string created_at
    }
```

### 6.2 数据定义语言

```sql
CREATE TABLE IF NOT EXISTS work_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id INTEGER NOT NULL UNIQUE,
  assignee TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  deadline TEXT NOT NULL,
  escalation_level INTEGER DEFAULT 0,
  escalation_rule_id INTEGER,
  created_by TEXT,
  result TEXT,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  accepted_at TEXT,
  completed_at TEXT,
  escalated_at TEXT,
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (alert_id) REFERENCES alerts(id) ON DELETE CASCADE,
  FOREIGN KEY (escalation_rule_id) REFERENCES escalation_rules(id)
);
CREATE INDEX IF NOT EXISTS idx_wo_status ON work_orders(status);
CREATE INDEX IF NOT EXISTS idx_wo_assignee ON work_orders(assignee);
CREATE INDEX IF NOT EXISTS idx_wo_deadline ON work_orders(deadline);

CREATE TABLE IF NOT EXISTS work_order_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  work_order_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  operator TEXT,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (work_order_id) REFERENCES work_orders(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_wol_wo_id ON work_order_logs(work_order_id);

CREATE TABLE IF NOT EXISTS escalation_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  timeout_hours INTEGER NOT NULL,
  action_type TEXT NOT NULL DEFAULT 'notify',
  action_config TEXT,
  enabled INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);
```
