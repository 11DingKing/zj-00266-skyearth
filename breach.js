const SEVERITY = {
  NORMAL: "normal",
  WARNING: "warning",
  CRITICAL: "critical",
};

function evaluateBreach(value, rule) {
  let severity = SEVERITY.NORMAL;
  let breachRatio = 0;
  let breachDirection = null;
  let breachAmount = 0;

  if (rule.max_normal !== null && value > rule.max_normal) {
    const diff = value - rule.max_normal;
    breachDirection = "high";
    breachAmount = diff;
    if (rule.critical_threshold !== null && diff >= rule.critical_threshold) {
      severity = SEVERITY.CRITICAL;
      breachRatio = diff / (rule.warn_threshold || 1);
    } else if (rule.warn_threshold !== null && diff >= rule.warn_threshold) {
      severity = SEVERITY.WARNING;
      breachRatio = diff / rule.warn_threshold;
    }
  } else if (rule.min_normal !== null && value < rule.min_normal) {
    const diff = rule.min_normal - value;
    breachDirection = "low";
    breachAmount = diff;
    if (rule.critical_threshold !== null && diff >= rule.critical_threshold) {
      severity = SEVERITY.CRITICAL;
      breachRatio = diff / (rule.warn_threshold || 1);
    } else if (rule.warn_threshold !== null && diff >= rule.warn_threshold) {
      severity = SEVERITY.WARNING;
      breachRatio = diff / rule.warn_threshold;
    }
  }

  return { severity, breachRatio, breachDirection, breachAmount };
}

function mergeSeverity(existingSeverity, newSeverity) {
  if (
    existingSeverity === SEVERITY.CRITICAL || newSeverity === SEVERITY.CRITICAL
  ) {
    return SEVERITY.CRITICAL;
  }
  if (
    existingSeverity === SEVERITY.WARNING || newSeverity === SEVERITY.WARNING
  ) {
    return SEVERITY.WARNING;
  }
  return SEVERITY.NORMAL;
}

function calculateAlertLevel(breachCount) {
  return Math.min(5, 1 + Math.floor(breachCount / 3));
}

module.exports = {
  SEVERITY,
  evaluateBreach,
  mergeSeverity,
  calculateAlertLevel,
};
