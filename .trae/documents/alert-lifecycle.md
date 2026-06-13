# 空天地监测告警生命周期说明文档

## 目录

1. [核心概念与数据模型](#核心概念与数据模型)
2. [点位-数据源-指标三者关联](#点位-数据源-指标三者关联)
3. [告警生成：从观测读数到越界判定](#告警生成从观测读数到越界判定)
4. [持续越界合并与升级机制](#持续越界合并与升级机制)
5. [告警状态流转全流程](#告警状态流转全流程)
6. [工单与告警的联动](#工单与告警的联动)
7. [告警状态流转图](#告警状态流转图)
8. [关键代码索引](#关键代码索引)

---

## 核心概念与数据模型

### 告警（Alert）

告警是系统对监测指标超出正常范围的事件记录。一条告警对应**一个监测点位 + 一个指标**的组合。

核心字段说明：

| 字段 | 含义 | 说明 |
|------|------|------|
| `severity` | 告警级别 | `warning`（预警）/ `critical`（严重） |
| `status` | 告警状态 | `open` / `claimed` / `handling` / `closed` |
| `level` | 升级等级 | 1~5，每累计 3 次越界升 1 级，最高 5 级 |
| `breach_count` | 越界次数 | 同一条告警累计被触发的次数 |
| `min_value` / `max_value` | 越界期间极值 | 告警持续期间观测到的最小/最大值 |
| `first_breach_at` / `last_breach_at` | 首次/末次越界时间 | 记录告警持续时长 |

> 代码定义见 [services.js 第 9-14 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L9-L14) 中的 `ALERT_STATUS` 常量，以及 [db.js 第 81-108 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/db.js#L81-L108) 的 alerts 表结构。

---

## 点位-数据源-指标三者关联

### 关系模型

三者是**层级约束**关系，通过外键串联：

```
monitoring_points (监测点位)
        │
        │ 1:N
        ▼
point_data_sources (点位-数据源挂接表)
        │
        │ N:1
        ▼
data_source_types (数据源类型)
        │
        │ 1:N
        ▼
metric_types (指标类型)
```

### 三层校验

一条观测数据（observation）要写入系统，必须通过**三道关**：

1. **点位关**：点位是否存在
2. **挂接关**：该点位是否挂接了对应数据源，且状态为 `active`
3. **匹配关**：指标是否属于该数据源类型

校验逻辑见 [services.js 第 148-202 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L148-L202) 的 `validateObservationData` 函数。

### 示例数据

以初始化数据为例：

- **数据源类型**（共 3 种）：
  - `satellite` 卫星遥感
  - `drone` 无人机航测
  - `ground_sensor` 地面传感器

- **指标与来源对应**：
  - `ndvi` 植被指数 → 卫星遥感
  - `coverage` 植被覆盖度 → 无人机航测
  - `soil_moisture` 土壤墒情 → 地面传感器
  - `air_temp` 气温 → 地面传感器
  - `air_humidity` 空气湿度 → 地面传感器
  - `rainfall` 降雨量 → 地面传感器

- **点位**（如 `WL-A01` 芦苇荡A区）同时挂接了卫星、无人机、地面三种数据源，因此可以产生多种指标的观测数据。

---

## 告警生成：从观测读数到越界判定

### 告警规则（Alert Rule）

每个指标对应一条告警规则，定义了正常区间和越界阈值。

规则字段：

| 字段 | 含义 |
|------|------|
| `min_normal` | 正常区间下限（低于则越界） |
| `max_normal` | 正常区间上限（高于则越界） |
| `warn_threshold` | 预警级越界幅度阈值 |
| `critical_threshold` | 严重级越界幅度阈值 |

### 越界判定逻辑

核心函数：`evaluateBreach(value, rule)` —— [services.js 第 368-393 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L368-L393)

判定步骤：

1. **判断越界方向**：
   - 若 `value > max_normal` → 上限越界
   - 若 `value < min_normal` → 下限越界
   - 否则 → 正常（`normal`）

2. **计算越界幅度** `diff`：
   - 上限越界：`diff = value - max_normal`
   - 下限越界：`diff = min_normal - value`

3. **按幅度分级**：
   - `diff >= critical_threshold` → `critical`（严重）
   - `diff >= warn_threshold` → `warning`（预警）
   - 否则 → `normal`（正常，不产生告警）

4. **越界比例** `breachRatio`：越界幅度与预警阈值的比值，可用于展示越界严重程度。

### 示例

以土壤墒情（`soil_moisture`）为例，规则配置：
- `min_normal = 20`（低于 20% 算越界）
- `max_normal = 60`（高于 60% 算越界）
- `warn_threshold = 10`（偏离 10 个点到预警级）
- `critical_threshold = 20`（偏离 20 个点到严重级）

| 读数 | 是否越界 | 级别 | 越界幅度 |
|------|----------|------|----------|
| 25% | 否 | normal | - |
| 15% | 是（下限） | warning | 5（=20-15） |
| 0% | 是（下限） | critical | 20（=20-0） |
| 70% | 是（上限） | warning | 10（=70-60） |
| 90% | 是（上限） | critical | 30（=90-60） |

### 观测数据写入即触发告警

观测数据通过 `/api/observations` 接口写入时，会同步调用 `processAlertForObservation` 进行告警处理。

入口在 [services.js 第 395-412 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L395-L412) 的 `insertObservation` 函数。

---

## 持续越界合并与升级机制

### 合并规则

**同一个点位 + 同一个指标**，如果已有状态为 `open` / `claimed` / `handling` 的未关闭告警，则**不创建新告警**，而是更新原有告警。

查询条件见 [services.js 第 421-429 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L421-L429)：

```sql
WHERE point_id = ? AND metric_id = ? 
  AND status IN ('open', 'claimed', 'handling')
ORDER BY id DESC LIMIT 1
```

### 合并时更新的字段

当新的越界观测到来并命中已有告警时，会更新以下字段：

| 字段 | 更新逻辑 |
|------|----------|
| `last_observation_id` | 指向最新的观测记录 |
| `breach_count` | `+ 1`，累计越界次数 |
| `level` | 每 3 次越界升 1 级，最高 5 级：`min(5, 1 + floor(breach_count / 3))` |
| `min_value` | 取历史最小值与新值的较小者 |
| `max_value` | 取历史最大值与新值的较大者 |
| `severity` | **就高不就低**：只要有一次是 critical，就保持 critical |
| `last_breach_at` | 更新为最新观测时间 |
| `updated_at` | 更新为当前时间 |

代码实现见 [services.js 第 431-465 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L431-L465)。

### 升级示例

某点位土壤墒情指标持续偏低：

| 第几次越界 | breach_count | level | 说明 |
|-----------|-------------|-------|------|
| 第 1 次 | 1 | 1 | 新告警，等级 1 |
| 第 2 次 | 2 | 1 | 未到升级阈值 |
| 第 3 次 | 3 | 2 | 满 3 次，升到 2 级 |
| 第 4 次 | 4 | 2 | - |
| 第 5 次 | 5 | 2 | - |
| 第 6 次 | 6 | 3 | 满 6 次，升到 3 级 |
| ... | ... | ... | 以此类推，最高 5 级 |

> **设计要点**：`level` 反映的是告警的**持续严重程度**，区别于 `severity` 反映的单次越界幅度。两者从不同维度描述告警严重度。

---

## 告警状态流转全流程

### 四种状态

| 状态 | 英文标识 | 含义 |
|------|----------|------|
| 待处理 | `open` | 告警刚产生，无人认领 |
| 已认领 | `claimed` | 已被某人认领，但尚未开始处置 |
| 处理中 | `handling` | 正在处置中 |
| 已关闭 | `closed` | 处置完成，告警关闭 |

### 状态转换路径

```
open ──claim──▶ claimed ──handle──▶ handling ──close──▶ closed
  │                │                    │
  └────dispatch───┴────────────────────┘
       (派单直接进入 claimed)
```

### 各操作详解

#### 1. 认领（Claim）

- **入口**：`POST /api/alerts/:id/claim`
- **函数**：`claimAlert(id, operator)` —— [services.js 第 596-621 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L596-L621)
- **效果**：
  - 状态 `open` → `claimed`
  - 记录 `claimed_by`（认领人）和 `claimed_at`（认领时间）
  - 写入一条 `alert_disposals` 处置日志
- **约束**：已关闭的告警不能认领

#### 2. 处置（Handle）

- **入口**：`POST /api/alerts/:id/handle`
- **函数**：`handleAlert(id, data)` —— [services.js 第 623-658 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L623-L658)
- **效果**：
  - 状态 → `handling`
  - 记录 `handler`（处置人）、`handled_at`、`handle_result`、`handle_note`
  - 写入处置日志
- **注意**：这是直接对告警的处置操作，与工单体系的处置是两条路径

#### 3. 关闭（Close）

- **入口**：`POST /api/alerts/:id/close`
- **函数**：`closeAlert(id, data)` —— [services.js 第 660-688 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L660-L688)
- **效果**：
  - 状态 → `closed`
  - 记录 `closed_at`、`handle_result`、`handle_note`
  - 写入处置日志
- **注意**：告警一旦关闭，后续同一指标再次越界会产生**新告警**，而不是续接旧告警

#### 4. 派单（Dispatch）

派单是连接告警与工单的桥梁，详见下一节。

---

## 工单与告警的联动

### 工单体系概览

工单（Work Order）是告警的**处置执行单元**。一条告警可以产生一条工单（1:1 关系），工单有自己独立的状态流转和升级机制。

工单状态：

| 状态 | 英文标识 | 含义 |
|------|----------|------|
| 待接单 | `pending` | 工单已创建，等待责任人接单 |
| 已接单 | `accepted` | 责任人已接单 |
| 处置中 | `processing` | 正在处置 |
| 已完成 | `completed` | 处置完成 |
| 已升级 | `escalated` | 超时或手动升级 |

> 常量定义见 [services.js 第 16-22 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L16-L22) 的 `WORK_ORDER_STATUS`。

### 派单（Dispatch）

- **入口**：`POST /api/alerts/:id/dispatch`
- **函数**：`dispatchAlert(alertId, data)` —— [services.js 第 808-892 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L808-L892)
- **输入**：责任人（`assignee`）、处置时限（`deadline_hours` 或 `deadline`）、备注
- **效果**：
  1. 创建一条 `work_orders` 记录，状态 `pending`
  2. 写入工单日志（`work_order_logs`）
  3. 关联告警状态变为 `claimed`，记录认领人
  4. 写入告警处置日志
- **约束**：
  - 已关闭的告警不能派单
  - 已有工单的告警不能重复派单

### 工单生命周期操作

| 操作 | 入口 | 前置状态 | 后置状态 | 说明 |
|------|------|----------|----------|------|
| 接单 | `acceptWorkOrder` | `pending` | `accepted` | 责任人确认接手，告警同步进入 `handling` |
| 更新处置 | `processWorkOrder` | `accepted` / `processing` | `processing` | 提交处置进展记录 |
| 完成工单 | `completeWorkOrder` | `accepted` / `processing` / `escalated` | `completed` | 处置完成，同步关闭告警 |
| 申请延期 | `extendWorkOrder` | 非 completed | 不变 | 延长 deadline，写入日志 |
| 手动升级 | `escalateWorkOrder` | 非 completed | `escalated` | 手动触发升级，level + 1 |
| 超时自动升级 | `checkAndEscalateOverdue` | 非 completed 且超时 | `escalated` | 定时调度自动升级 |

### 超时自动升级机制

- **调度函数**：`checkAndEscalateOverdue()` —— [services.js 第 1138-1190 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L1138-L1190)
- **触发方式**：通过 `POST /api/escalation/check` 手动触发（生产环境应接入定时任务）
- **升级规则**（`escalation_rules` 表）：
  - L1：超时 2 小时 → 通知
  - L2：超时 4 小时 → 转派主管
  - L3：超时 8 小时 → 升级为紧急事件
- **升级逻辑**：
  1. 找出所有未完成且已超时的工单
  2. 计算超时小时数
  3. 对照升级规则判断是否应升级到下一级
  4. 若需要升级则调用 `escalateWorkOrder`（标记为 `auto_escalated`）

### 工单完成 → 告警关闭

工单完成时会同步调用 `closeAlert` 关闭关联告警，确保两者状态一致。

代码见 [services.js 第 1044-1048 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L1044-L1048)。

---

## 告警状态流转图

### 告警本体状态流转

```mermaid
stateDiagram-v2
    [*] --> open : 观测越界\n(首次触发)
    open --> claimed : 认领 / 派单
    claimed --> handling : 开始处置\n(接单/handle)
    handling --> closed : 关闭 / 工单完成
    open --> closed : 直接关闭
    claimed --> closed : 直接关闭
    handling --> handling : 持续越界\n(breach_count++)\n(level升级)
    open --> open : 持续越界\n(breach_count++)\n(level升级)
    claimed --> claimed : 持续越界\n(breach_count++)\n(level升级)
    closed --> [*]

    note right of open
      待处理
      无人认领
    end note

    note right of claimed
      已认领
      有责任人
    end note

    note right of handling
      处理中
      正在处置
    end note

    note right of closed
      已关闭
      后续同指标越界
      产生新告警
    end note
```

### 工单状态流转

```mermaid
stateDiagram-v2
    [*] --> pending : 派单创建
    pending --> accepted : 接单
    accepted --> processing : 更新处置
    processing --> processing : 持续更新
    accepted --> completed : 直接完成
    processing --> completed : 完成工单
    pending --> escalated : 超时升级 / 手动升级
    accepted --> escalated : 超时升级 / 手动升级
    processing --> escalated : 超时升级 / 手动升级
    escalated --> completed : 完成工单
    completed --> [*]

    note right of pending
      待接单
      deadline倒计时
    end note

    note right of escalated
      已升级
      escalation_level+1
    end note
```

### 端到端全链路图

```mermaid
flowchart TD
    subgraph 数据采集层
        A1[卫星遥感]
        A2[无人机航测]
        A3[地面传感器]
    end

    subgraph 数据接入层
        B[观测数据写入\n/api/observations]
    end

    subgraph 校验层
        C1{点位存在?}
        C2{点位挂接数据源?}
        C3{指标与来源匹配?}
    end

    subgraph 告警判定层
        D[查询告警规则\nalert_rules]
        E[越界判定\nevaluateBreach]
        F{是否越界?}
        G{有未关闭告警?}
    end

    subgraph 告警合并层
        H[创建新告警\nstatus=open\nlevel=1]
        I[更新已有告警\nbreach_count++\nlevel升级\nseverity就高]
    end

    subgraph 告警处置层
        J[告警列表]
        K[认领 claim]
        L[派单 dispatch]
        M[处置 handle]
        N[关闭 close]
    end

    subgraph 工单体系
        O[工单创建\nstatus=pending]
        P[接单 accepted]
        Q[处置中 processing]
        R[已升级 escalated]
        S[已完成 completed]
        T[超时自动升级\ncheckAndEscalateOverdue]
    end

    A1 --> B
    A2 --> B
    A3 --> B

    B --> C1
    C1 -->|是| C2
    C2 -->|是| C3
    C3 -->|是| D
    D --> E
    E --> F

    F -->|否| Z[正常，不产生告警]
    F -->|是| G

    G -->|否| H
    G -->|是| I

    H --> J
    I --> J

    J --> K
    J --> L
    J --> M
    J --> N

    L --> O
    O --> P
    P --> Q
    Q --> S
    P --> S
    O --> T
    P --> T
    Q --> T
    T --> R
    R --> S

    S --> N

    K --> M
    M --> N
```

---

## 关键代码索引

### 数据模型

- 数据库表定义：[db.js 第 10-168 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/db.js#L10-L168)
- 状态常量定义：[services.js 第 3-22 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L3-L22)

### 点位-数据源-指标关联

- 数据源-指标校验：[services.js 第 148-170 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L148-L170)
- 点位-数据源挂接校验：[services.js 第 172-196 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L172-L196)
- 综合校验入口：[services.js 第 198-202 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L198-L202)

### 越界判定

- 越界评估函数：[services.js 第 368-393 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L368-L393)
- 告警规则查询：[services.js 第 329-333 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L329-L333)

### 告警生成与合并

- 观测写入触发告警：[services.js 第 395-412 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L395-L412)
- 告警处理主函数：[services.js 第 414-492 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L414-L492)

### 告警生命周期操作

- 认领：[services.js 第 596-621 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L596-L621)
- 处置：[services.js 第 623-658 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L623-L658)
- 关闭：[services.js 第 660-688 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L660-L688)

### 工单体系

- 派单：[services.js 第 808-892 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L808-L892)
- 接单：[services.js 第 957-985 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L957-L985)
- 处置更新：[services.js 第 987-1012 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L987-L1012)
- 完成：[services.js 第 1014-1051 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L1014-L1051)
- 延期：[services.js 第 1053-1090 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L1053-L1090)
- 升级：[services.js 第 1092-1136 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L1092-L1136)
- 超时自动升级检查：[services.js 第 1138-1190 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/services.js#L1138-L1190)

### API 路由

- 告警相关路由：[routes.js 第 155-209 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/routes.js#L155-L209)
- 工单相关路由：[routes.js 第 211-270 行](file:///Users/ding/Documents/SOLOCODE%203/0612/macmini/zj-00266-skyearth-4/routes.js#L211-L270)
