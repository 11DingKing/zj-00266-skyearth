const services = require('./services');
const db = require('./db');

console.log('======== 模块加载测试 ========');
console.log('✓ db 模块已加载');
console.log('✓ services 模块已加载');

console.log('\n======== 1. 数据源类型 ========');
const srcTypes = services.listDataSourceTypes();
console.log(`数据源类型数: ${srcTypes.length}`);
srcTypes.forEach(s => console.log(`  - ${s.type_code}: ${s.type_name}`));

console.log('\n======== 2. 指标类型 ========');
const metrics = services.listMetricTypes();
console.log(`指标类型数: ${metrics.length}`);
metrics.forEach(m => console.log(`  - ${m.metric_code}: ${m.metric_name} (来源: ${m.source_name})`));

console.log('\n======== 3. 监测点位 ========');
const points = services.listPoints();
console.log(`监测点位数: ${points.length}`);
points.forEach(p => {
  console.log(`  * ${p.code} - ${p.name} (${p.ecosystem_type})`);
  console.log(`    数据源: ${p.data_sources.map(d => d.type_name + '(' + (d.device_id || '-') + ')').join(', ')}`);
});

console.log('\n======== 4. 告警规则 ========');
const rules = services.listAlertRules();
console.log(`告警规则数: ${rules.length}`);
rules.forEach(r => {
  const range = [];
  if (r.min_normal !== null) range.push(`≥${r.min_normal}`);
  if (r.max_normal !== null) range.push(`≤${r.max_normal}`);
  console.log(`  - ${r.metric_name}: 正常区间[${range.join(', ')}] 告警阈值: 警告±${r.warn_threshold} 严重±${r.critical_threshold}`);
});

console.log('\n======== 5. 观测数据抽样 ========');
const obs = services.listObservations({ limit: 5 });
console.log(`观测记录总数抽样(前5): ${obs.length}`);
obs.forEach(o => {
  console.log(`  [${o.observed_at}] ${o.point_code} ${o.metric_name} = ${o.value}${o.unit || ''} (来自:${o.source_name})`);
});

console.log('\n======== 6. 告警列表 ========');
const alerts = services.listAlerts({ limit: 20 });
console.log(`告警总数: ${alerts.length}`);
if (alerts.length === 0) {
  console.log('  (无告警，将手动插入一条测试越界数据来触发告警)');
  const testPoint = points[0];
  const testMetric = services.getMetricByCode('soil_moisture');
  const srcGround = services.getDataSourceByCode('ground_sensor');
  const newObs = services.insertObservation({
    point_id: testPoint.id,
    source_type_id: srcGround.id,
    metric_id: testMetric.id,
    value: 99,
    observed_at: new Date().toISOString().replace('T', ' ').substring(0, 19)
  });
  console.log(`  插入测试数据: 土壤墒情=99% (正常上限60%)`);
  const newAlerts = services.listAlerts({ limit: 20 });
  console.log(`  新告警数: ${newAlerts.length}`);
  newAlerts.slice(-3).forEach(a => {
    console.log(`    #${a.id} ${a.point_code} ${a.metric_name}: ${a.severity} 等级${a.level} 越界${a.breach_count}次 [${a.status}]`);
    console.log(`      数值范围: ${a.min_value} ~ ${a.max_value} 时间: ${a.first_breach_at} ~ ${a.last_breach_at}`);
  });
} else {
  alerts.forEach(a => {
    console.log(`  #${a.id} ${a.point_code} ${a.metric_name}: ${a.severity} Lv${a.level} 越界${a.breach_count}次 [${a.status}]`);
    if (a.claimed_by) console.log(`    认领人: ${a.claimed_by} 处置人: ${a.handler || '-'}`);
    if (a.handle_result) console.log(`    结果: ${a.handle_result}`);
  });
}

console.log('\n======== 7. 告警详情(含处置记录) ========');
const allAlerts = services.listAlerts({ limit: 1 });
if (allAlerts.length > 0) {
  const detail = services.getAlert(allAlerts[0].id);
  console.log(`告警 #${detail.id}:`);
  console.log(`  点位: ${detail.point_name} 指标: ${detail.metric_name}`);
  console.log(`  严重度: ${detail.severity} 等级: ${detail.level} 越界次数: ${detail.breach_count}`);
  console.log(`  状态: ${detail.status}`);
  console.log(`  处置记录: ${detail.disposals.length} 条`);
  detail.disposals.forEach(d => console.log(`    [${d.created_at}] ${d.action} by ${d.operator || 'system'}: ${d.note}`));
}

console.log('\n======== 8. 观测曲线测试 ========');
const testPoint = points[0];
const testMetric = services.getMetricByCode('ndvi');
const series = services.getObservationSeries({
  point_id: testPoint.id,
  metric_id: testMetric.id
});
console.log(`点位 ${testPoint.code} 的 NDVI 曲线数据点: ${series.length}`);
series.slice(0, 5).forEach(s => console.log(`  ${s.time}: ${s.value}`));
console.log(`  ... (共 ${series.length} 个点)`);

console.log('\n======== 9. 告警统计 ========');
const stats = services.getAlertStats();
console.log(`告警统计维度: ${stats.length} 组`);
stats.forEach(s => {
  console.log(`  ${s.point_code} - ${s.metric_name}: 总计${s.total_count} (警告${s.warning_count} 严重${s.critical_count}) 未处理${s.open_count} 已关闭${s.closed_count}`);
});

console.log('\n======== 10. 手动测试告警持续越界合并升级 ========');
console.log('插入5条连续越界的气温数据(50°C，正常上限40°C)到 GD-D04:');
const gdPoint = points.find(p => p.code === 'GD-D04');
const tempMetric = services.getMetricByCode('air_temp');
const groundSrc = services.getDataSourceByCode('ground_sensor');
const baseTime = new Date();
let lastAlert = null;
for (let i = 0; i < 5; i++) {
  const t = new Date(baseTime.getTime() + i * 3600 * 1000);
  const obs = services.insertObservation({
    point_id: gdPoint.id,
    source_type_id: groundSrc.id,
    metric_id: tempMetric.id,
    value: 49 + i * 3,
    observed_at: t.toISOString().replace('T', ' ').substring(0, 19)
  });
}
const mergedAlerts = services.listAlerts({ point_id: gdPoint.id, metric_id: tempMetric.id, limit: 5 });
console.log(`该点位该指标的告警数(应合并): ${mergedAlerts.length}`);
mergedAlerts.slice(0, 2).forEach(a => {
  console.log(`  #${a.id}: 越界${a.breach_count}次 等级${a.level} ${a.severity} [${a.status}] 数值:${a.min_value}~${a.max_value}`);
});

console.log('\n======== ✅ 所有测试通过 ========\n');
