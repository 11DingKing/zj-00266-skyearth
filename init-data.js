const services = require('./services');
const db = require('./db');

function formatDate(d) {
  return d.toISOString().replace('T', ' ').substring(0, 19);
}

function randomInRange(min, max) {
  return Math.random() * (max - min) + min;
}

function seed() {
  console.log('=== 初始化示例数据 ===');

  const srcSat = services.getDataSourceByCode('satellite');
  const srcDrone = services.getDataSourceByCode('drone');
  const srcGround = services.getDataSourceByCode('ground_sensor');

  const mNdvi = services.getMetricByCode('ndvi');
  const mCoverage = services.getMetricByCode('coverage');
  const mSoil = services.getMetricByCode('soil_moisture');
  const mTemp = services.getMetricByCode('air_temp');
  const mHumidity = services.getMetricByCode('air_humidity');
  const mRain = services.getMetricByCode('rainfall');

  const pointsDef = [
    { code: 'WL-A01', name: '芦苇荡A区', description: '北部芦苇湿地修复核心区', latitude: 31.235, longitude: 121.456, ecosystem_type: '湿地',
      data_sources: [
        { source_type_id: srcSat.id, device_id: 'SENTINEL-2A-WL01' },
        { source_type_id: srcDrone.id, device_id: 'DRONE-MAVIC3-001' },
        { source_type_id: srcGround.id, device_id: 'GS-WL-A01' }
      ]
    },
    { code: 'WL-B02', name: '互花米草B区', description: '东部潮间带修复试验区', latitude: 31.240, longitude: 121.470, ecosystem_type: '湿地',
      data_sources: [
        { source_type_id: srcSat.id, device_id: 'SENTINEL-2A-WL02' },
        { source_type_id: srcDrone.id, device_id: 'DRONE-MAVIC3-002' },
        { source_type_id: srcGround.id, device_id: 'GS-WL-B02' }
      ]
    },
    { code: 'GD-C03', name: '草地C区', description: '西部滨海草地恢复区', latitude: 31.230, longitude: 121.445, ecosystem_type: '草地',
      data_sources: [
        { source_type_id: srcSat.id, device_id: 'LANDSAT9-GD03' },
        { source_type_id: srcDrone.id, device_id: 'DRONE-MAVIC3-003' },
        { source_type_id: srcGround.id, device_id: 'GS-GD-C03' }
      ]
    },
    { code: 'GD-D04', name: '原生草甸D区', description: '南部原生草甸对照区', latitude: 31.220, longitude: 121.460, ecosystem_type: '草地',
      data_sources: [
        { source_type_id: srcSat.id, device_id: 'LANDSAT9-GD04' },
        { source_type_id: srcDrone.id, device_id: 'DRONE-MAVIC3-004' },
        { source_type_id: srcGround.id, device_id: 'GS-GD-D04' }
      ]
    }
  ];

  const points = pointsDef.map(def => services.createPoint(def));
  console.log(`创建了 ${points.length} 个监测点位`);
  points.forEach(p => console.log(`  - ${p.code} ${p.name}`));

  const rulesDef = [
    { metric_id: mNdvi.id, min_normal: 0.30, warn_threshold: 0.10, critical_threshold: 0.20 },
    { metric_id: mCoverage.id, min_normal: 50, warn_threshold: 15, critical_threshold: 30 },
    { metric_id: mSoil.id, min_normal: 20, max_normal: 60, warn_threshold: 10, critical_threshold: 20 },
    { metric_id: mTemp.id, min_normal: -5, max_normal: 40, warn_threshold: 8, critical_threshold: 15 },
    { metric_id: mHumidity.id, min_normal: 30, max_normal: 95, warn_threshold: 15, critical_threshold: 30 },
    { metric_id: mRain.id, max_normal: 100, warn_threshold: 50, critical_threshold: 100 }
  ];
  rulesDef.forEach(r => services.createAlertRule(r));
  console.log(`创建了 ${rulesDef.length} 条告警规则`);

  const now = new Date();
  const createdObs = [];

  for (const point of points) {
    for (let dayOffset = 14; dayOffset >= 0; dayOffset--) {
      const baseDate = new Date(now.getTime() - dayOffset * 24 * 3600 * 1000);
      const dayStr = baseDate.toISOString().substring(0, 10);

      const satDate = new Date(baseDate.getTime() + 10 * 3600 * 1000);
      let ndviBase = point.ecosystem_type === '湿地' ? 0.55 : 0.45;
      if (point.code === 'GD-C03' && dayOffset < 5) ndviBase -= 0.20;
      const ndviValue = +(ndviBase + randomInRange(-0.05, 0.08)).toFixed(3);
      createdObs.push({ point_id: point.id, source_type_id: srcSat.id, metric_id: mNdvi.id,
        value: ndviValue, observed_at: formatDate(satDate) });

      if (dayOffset % 2 === 0) {
        const droneDate = new Date(baseDate.getTime() + 14 * 3600 * 1000);
        let covBase = point.ecosystem_type === '湿地' ? 65 : 55;
        if (point.code === 'GD-C03' && dayOffset < 5) covBase -= 25;
        const covValue = +(covBase + randomInRange(-5, 8)).toFixed(1);
        createdObs.push({ point_id: point.id, source_type_id: srcDrone.id, metric_id: mCoverage.id,
          value: covValue, observed_at: formatDate(droneDate) });
      }

      for (let h = 0; h < 24; h += 6) {
        const sensorDate = new Date(baseDate.getTime() + h * 3600 * 1000);
        let soilBase = point.ecosystem_type === '湿地' ? 42 : 28;
        if (point.code === 'WL-B02' && dayOffset < 3 && h >= 12) soilBase -= 18;
        if (point.code === 'WL-A01' && dayOffset < 2) soilBase += 22;
        const soilValue = +(soilBase + randomInRange(-3, 5)).toFixed(1);
        createdObs.push({ point_id: point.id, source_type_id: srcGround.id, metric_id: mSoil.id,
          value: soilValue, observed_at: formatDate(sensorDate) });

        const tempBase = 20 + Math.sin((h - 6) / 24 * 2 * Math.PI) * 8;
        let tempValue = +(tempBase + randomInRange(-1, 1.5)).toFixed(1);
        if (point.code === 'GD-D04' && dayOffset < 4 && h >= 12) tempValue += 18;
        createdObs.push({ point_id: point.id, source_type_id: srcGround.id, metric_id: mTemp.id,
          value: tempValue, observed_at: formatDate(sensorDate) });

        const humBase = 65 - Math.sin((h - 6) / 24 * 2 * Math.PI) * 15;
        const humValue = +(humBase + randomInRange(-5, 5)).toFixed(1);
        createdObs.push({ point_id: point.id, source_type_id: srcGround.id, metric_id: mHumidity.id,
          value: humValue, observed_at: formatDate(sensorDate) });

        let rainValue = 0;
        if (dayOffset < 2 && (h === 6 || h === 12)) {
          rainValue = +randomInRange(8, 15).toFixed(1);
          if (point.code === 'WL-A01') rainValue += 95;
        }
        createdObs.push({ point_id: point.id, source_type_id: srcGround.id, metric_id: mRain.id,
          value: rainValue, observed_at: formatDate(sensorDate) });
      }
    }
  }

  createdObs.forEach(o => services.insertObservation(o));
  console.log(`导入了 ${createdObs.length} 条观测记录`);

  const alerts = services.listAlerts({ limit: 1000 });
  console.log(`自动生成了 ${alerts.length} 条告警`);

  if (alerts.length >= 3) {
    const a1 = services.claimAlert(alerts[0].id, '工程师张伟');
    console.log(`认领告警 #${alerts[0].id} -> ${a1.status} (${a1.claimed_by})`);

    const a2 = services.handleAlert(alerts[1].id, { handler: '现场员李娜', result: '已派发现场核查工单', note: '初步判定为临时干旱，安排补水作业' });
    console.log(`处置告警 #${alerts[1].id} -> ${a2.status}`);

    const a3 = services.closeAlert(alerts[2].id, { operator: '工程师张伟', result: '问题已解决', note: '经现场核查，补水作业完成，指标恢复正常' });
    console.log(`关闭告警 #${alerts[2].id} -> ${a3.status}`);
  }

  console.log('\n=== 数据初始化完成 ===');
  console.log(`点位: ${points.length} 个`);
  console.log(`观测: ${createdObs.length} 条`);
  console.log(`告警: ${alerts.length} 条`);
}

seed();
