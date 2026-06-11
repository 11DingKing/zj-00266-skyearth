const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const routes = require('./routes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ extended: true }));

app.use('/api', routes);

app.use((err, req, res, next) => {
  console.error('[ERROR]', err);
  res.status(500).json({ error: '服务器内部错误', message: err.message });
});

app.listen(PORT, () => {
  console.log(`
========================================
  湿地草地修复区监测预警后端系统
  服务已启动: http://localhost:${PORT}
  API前缀:   http://localhost:${PORT}/api
========================================
  主要接口:
    GET  /api/health                      健康检查
    GET  /api/points                      监测点位列表
    POST /api/points                      新建监测点位
    POST /api/observations                接收观测数据(单条/批量)
    GET  /api/observations                查询观测记录
    GET  /api/alerts                      查询告警列表
    POST /api/alerts/:id/claim            认领告警
    POST /api/alerts/:id/handle           标注处理结果
    POST /api/alerts/:id/close            关闭告警
    GET  /api/stats/observations-series   观测曲线
    GET  /api/stats/alerts                告警统计
========================================
  `);
});

module.exports = app;
