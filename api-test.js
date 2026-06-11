const http = require('http');
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const routes = require('./routes');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use('/api', routes);

const PORT = 3999;
const server = app.listen(PORT, async () => {
  console.log('======== API 路由测试 (真实HTTP) =========\n');

  const assertEq = (name, actual, expected) => {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    console.log(`  ${ok ? '✓' : '✗'} ${name}: ${ok ? 'OK' : `期望 ${JSON.stringify(expected)} 实际 ${JSON.stringify(actual)}`}`);
    return ok;
  };

  function httpReq(method, path, body = null) {
    return new Promise((resolve, reject) => {
      const postData = body ? JSON.stringify(body) : null;
      const options = {
        hostname: 'localhost',
        port: PORT,
        path,
        method,
        headers: { 'Content-Type': 'application/json' }
      };
      if (postData) options.headers['Content-Length'] = Buffer.byteLength(postData);
      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try { resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null }); }
          catch (e) { resolve({ status: res.statusCode, body: data }); }
        });
      });
      req.on('error', reject);
      if (postData) req.write(postData);
      req.end();
    });
  }

  let r;
  try {
    console.log('[1] GET /api/health');
    r = await httpReq('GET', '/api/health');
    assertEq('状态码', r.status, 200);
    assertEq('返回 status', r.body.status, 'ok');

    console.log('\n[2] GET /api/source-types');
    r = await httpReq('GET', '/api/source-types');
    assertEq('状态码', r.status, 200);
    assertEq('数据源数', r.body.data.length, 3);

    console.log('\n[3] GET /api/metric-types');
    r = await httpReq('GET', '/api/metric-types');
    assertEq('状态码', r.status, 200);
    assertEq('指标数', r.body.data.length, 6);

    console.log('\n[4] GET /api/points');
    r = await httpReq('GET', '/api/points');
    assertEq('状态码', r.status, 200);
    assertEq('点位数>=4', r.body.data.length >= 4, true);
    const points = r.body.data;
    console.log(`    点位: ${points.map(p => p.code).join(', ')}`);

    console.log('\n[5] GET /api/points/:id');
    r = await httpReq('GET', `/api/points/${points[0].id}`);
    assertEq('状态码', r.status, 200);
    assertEq('点位code', r.body.data.code, points[0].code);
    assertEq('有数据源', r.body.data.data_sources.length >= 1, true);

    console.log('\n[6] POST /api/points (新建)');
    r = await httpReq('POST', '/api/points', {
      code: 'TEST-XX',
      name: '测试点位',
      ecosystem_type: '草地',
      data_sources: [{ source_type_id: 1 }]
    });
    assertEq('状态码', r.status, 200);
    assertEq('新建点位code', r.body.data.code, 'TEST-XX');
    const testId = r.body.data.id;

    console.log('\n[7] PUT /api/points/:id (更新)');
    r = await httpReq('PUT', `/api/points/${testId}`, { name: '测试点位-已更新' });
    assertEq('状态码', r.status, 200);
    assertEq('更新后name', r.body.data.name, '测试点位-已更新');

    console.log('\n[8] DELETE /api/points/:id');
    r = await httpReq('DELETE', `/api/points/${testId}`);
    assertEq('状态码', r.status, 200);
    assertEq('删除行数', r.body.data.deleted, 1);

    console.log('\n[9] GET /api/alert-rules');
    r = await httpReq('GET', '/api/alert-rules');
    assertEq('状态码', r.status, 200);
    assertEq('规则数', r.body.data.length, 6);

    console.log('\n[10] POST /api/observations (插入单条)');
    r = await httpReq('POST', '/api/observations', {
      point_id: points[0].id, source_type_id: 3, metric_id: 3,
      value: 40, observed_at: '2026-06-12 12:00:00'
    });
    assertEq('状态码', r.status, 200);
    assertEq('创建数>=1', r.body.data.created_count >= 1, true);

    console.log('\n[11] POST /api/observations (批量数组)');
    const batch = [0,1,2].map(i => ({
      point_id: points[0].id, source_type_id: 3, metric_id: 3,
      value: 35 + i, observed_at: `2026-06-12 1${i}:00:00`
    }));
    r = await httpReq('POST', '/api/observations', batch);
    assertEq('状态码', r.status, 200);
    assertEq('批量创建数', r.body.data.created_count, 3);

    console.log('\n[12] GET /api/observations (过滤+分页)');
    r = await httpReq('GET', `/api/observations?point_id=${points[0].id}&limit=5`);
    assertEq('状态码', r.status, 200);
    assertEq('返回<=5条', r.body.data.length <= 5, true);

    console.log('\n[13] GET /api/alerts (列表)');
    r = await httpReq('GET', '/api/alerts');
    assertEq('状态码', r.status, 200);
    const alerts = r.body.data;
    console.log(`    告警总数: ${alerts.length}`);
    alerts.slice(0,2).forEach(a => console.log(`      #${a.id} ${a.point_code} ${a.metric_name} ${a.severity} L${a.level} [${a.status}]`));

    console.log('\n[14] POST越界触发+查询 (验证持续越界合并)');
    for (let i = 0; i < 5; i++) {
      await httpReq('POST', '/api/observations', {
        point_id: points[3].id, source_type_id: 3, metric_id: 4,
        value: 50 + i * 2, observed_at: `2026-06-12 ${10+i}:00:00`
      });
    }
    r = await httpReq('GET', `/api/alerts?point_id=${points[3].id}&metric_id=4`);
    assertEq('合并为1条告警', r.body.data.length, 1);
    if (r.body.data[0]) {
      const a = r.body.data[0];
      console.log(`      合并告警: 越界${a.breach_count}次 等级${a.level} ${a.severity} 数值${a.min_value}~${a.max_value}`);
      assertEq('越界次数=5', a.breach_count >= 5, true);
    }

    console.log('\n[15] POST /api/alerts/:id/claim (认领)');
    r = await httpReq('GET', '/api/alerts?status=open&limit=1');
    const openAlert = r.body.data[0];
    if (openAlert) {
      r = await httpReq('POST', `/api/alerts/${openAlert.id}/claim`, { operator: '工程师张三' });
      assertEq('状态码', r.status, 200);
      assertEq('status=claimed', r.body.data.status, 'claimed');
      assertEq('认领人', r.body.data.claimed_by, '工程师张三');
    } else console.log('    (无open告警，跳过认领测试)');

    console.log('\n[16] POST /api/alerts/:id/handle (标注处置结果)');
    if (openAlert) {
      r = await httpReq('POST', `/api/alerts/${openAlert.id}/handle`, {
        handler: '现场员李四', result: '已派发工单', note: '补水作业安排中'
      });
      assertEq('状态码', r.status, 200);
      assertEq('status=handling', r.body.data.status, 'handling');
    }

    console.log('\n[17] GET /api/alerts/:id (详情含处置记录)');
    if (openAlert) {
      r = await httpReq('GET', `/api/alerts/${openAlert.id}`);
      assertEq('状态码', r.status, 200);
      assertEq('处置记录>=2条', r.body.data.disposals.length >= 2, true);
      console.log(`      处置流程: ${r.body.data.disposals.map(d=>d.action).join(' → ')}`);
    }

    console.log('\n[18] POST /api/alerts/:id/close (关闭告警)');
    if (openAlert) {
      r = await httpReq('POST', `/api/alerts/${openAlert.id}/close`, {
        operator: '王五主管', result: '已恢复', note: '指标回归正常范围'
      });
      assertEq('状态码', r.status, 200);
      assertEq('status=closed', r.body.data.status, 'closed');
    }

    console.log('\n[19] GET /api/stats/observations-series (观测曲线)');
    r = await httpReq('GET', `/api/stats/observations-series?point_id=${points[0].id}&metric_id=1`);
    assertEq('状态码', r.status, 200);
    console.log(`      ${r.body.data.length} 个数据点 (NDVI时序)`);
    assertEq('曲线有数据', r.body.data.length >= 1, true);

    console.log('\n[20] GET /api/stats/alerts (告警统计)');
    r = await httpReq('GET', '/api/stats/alerts');
    assertEq('状态码', r.status, 200);
    console.log(`      ${r.body.data.length} 个(点位+指标)维度`);
    r.body.data.slice(0,3).forEach(s => console.log(`        ${s.point_code}-${s.metric_code}: 总${s.total_count}(警告${s.warning_count}/严重${s.critical_count}) 未处理${s.open_count}`));

    console.log('\n======== ✅ API 测试全部完成 ========');
  } catch (e) {
    console.error('测试异常:', e);
  } finally {
    server.close();
  }
});
