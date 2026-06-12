const express = require("express");
const cors = require("cors");
const bodyParser = require("body-parser");
const path = require("path");
const routes = require("./routes");
const services = require("./services");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json({ limit: "10mb" }));
app.use(bodyParser.urlencoded({ extended: true }));

app.use("/api", routes);

const clientPath = path.join(__dirname, "client", "dist");
app.use(express.static(clientPath));
app.get("*", (req, res) => {
  if (!req.path.startsWith("/api")) {
    res.sendFile(path.join(clientPath, "index.html"));
  }
});

setInterval(() => {
  try {
    services.checkAndEscalateOverdue();
  } catch (e) {
    console.error("[ESCALATION CHECK ERROR]", e.message);
  }
}, 60 * 1000);

app.use((err, req, res, next) => {
  console.error("[ERROR]", err);
  res.status(500).json({ error: "服务器内部错误", message: err.message });
});

app.listen(PORT, () => {
  console.log(`
========================================
  湿地草地修复区监测预警系统
  服务已启动: http://localhost:${PORT}
  API前缀:   http://localhost:${PORT}/api
========================================
  告警相关:
    GET  /api/alerts                      告警列表(?with_work_order=true)
    POST /api/alerts/:id/dispatch         派单生成工单
    POST /api/alerts/:id/claim            认领告警
    POST /api/alerts/:id/handle           标注处理结果
    POST /api/alerts/:id/close            关闭告警
  工单相关:
    GET  /api/work-orders                 工单列表
    GET  /api/work-orders/stats           工单统计概览
    GET  /api/work-orders/:id             工单详情
    POST /api/work-orders/:id/accept      接单
    POST /api/work-orders/:id/process     提交处置记录
    POST /api/work-orders/:id/complete    完成工单
    POST /api/work-orders/:id/extend      申请延期
    POST /api/work-orders/:id/escalate    手动升级
    POST /api/escalation/check            手动触发超时检查
    GET  /api/escalation-rules            升级规则列表
  统计相关:
    GET  /api/stats/alerts                告警统计
    GET  /api/stats/disposal-by-assignee  按责任人处置时效
    GET  /api/stats/disposal-by-point     按点位处置时效
    GET  /api/stats/disposal-trend        处置时效趋势
========================================
  超时升级检查: 每60秒自动执行
========================================
  `);
});

module.exports = app;
