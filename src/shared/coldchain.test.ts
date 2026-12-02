import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMKT,
  calculateMonthlyBilling,
  estimateShelfLifeMargin,
  evaluateTelemetryPoint,
  getEscalationPlan,
  summarizeExcursions,
} from './coldchain.ts';

test('calculateMKT computes accurate Arrhenius Mean Kinetic Temperature', () => {
  // Constant 5.0°C readings should return 5.0°C
  assert.equal(calculateMKT([5.0, 5.0, 5.0, 5.0]), 5);

  // Brief high excursion pulls MKT non-linearly higher than arithmetic mean
  const mkt = calculateMKT([4.0, 4.0, 4.0, 20.0]);
  const arithmeticMean = (4 + 4 + 4 + 20) / 4; // 8.0°C
  assert.ok(mkt !== null);
  assert.ok(mkt > arithmeticMean, `Expected MKT (${mkt}) > arithmetic mean (${arithmeticMean})`);

  // Empty or invalid arrays return null
  assert.equal(calculateMKT([]), null);
});

test('evaluateTelemetryPoint classifies nominal, warning, critical, door correlation, and battery', () => {
  const nominal = evaluateTelemetryPoint({
    tempC: 4.5,
    minTempC: 2,
    maxTempC: 8,
    criticalDeltaC: 2,
    doorOpen: false,
    batteryMv: 3850,
    rssiDbm: -64,
  });
  assert.equal(nominal.severity, 'NOMINAL');
  assert.equal(nominal.breachKind, null);

  const warningDoor = evaluateTelemetryPoint({
    tempC: 9.1,
    minTempC: 2,
    maxTempC: 8,
    criticalDeltaC: 2,
    doorOpen: true,
    batteryMv: 3750,
    rssiDbm: -70,
  });
  assert.equal(warningDoor.severity, 'WARNING');
  assert.equal(warningDoor.breachKind, 'TEMP_HIGH');
  assert.equal(warningDoor.doorCorrelated, true);

  const criticalCold = evaluateTelemetryPoint({
    tempC: -0.5,
    minTempC: 2,
    maxTempC: 8,
    criticalDeltaC: 2,
    doorOpen: false,
    batteryMv: 3100,
    rssiDbm: -102,
  });
  assert.equal(criticalCold.severity, 'CRITICAL');
  assert.equal(criticalCold.breachKind, 'TEMP_LOW');
  assert.equal(criticalCold.batteryLow, true);
  assert.equal(criticalCold.weakSignal, true);
});

test('summarizeExcursions tracks duration, longest streak, and door vs equipment faults', () => {
  const summary = summarizeExcursions(
    [
      { ts: '2026-12-02T01:00:00Z', tempC: 4.2, doorOpen: false },
      { ts: '2026-12-02T01:05:00Z', tempC: 8.8, doorOpen: true },
      { ts: '2026-12-02T01:10:00Z', tempC: 9.4, doorOpen: true },
      { ts: '2026-12-02T01:15:00Z', tempC: 5.0, doorOpen: false },
      { ts: '2026-12-02T01:20:00Z', tempC: 10.2, doorOpen: false },
    ],
    2,
    8,
    5
  );

  assert.equal(summary.totalReadings, 5);
  assert.equal(summary.excursionReadings, 3);
  assert.equal(summary.excursionMinutes, 15);
  assert.equal(summary.longestStreakMinutes, 10);
  assert.equal(summary.peakTempC, 10.2);
  assert.equal(summary.minTempC, 4.2);
  assert.equal(summary.doorCorrelatedCount, 2);
  assert.equal(summary.equipmentDrivenCount, 1);
  assert.equal(summary.compliancePct, 40);
});

test('getEscalationPlan halts pending channels after acknowledgement', () => {
  const openPlan = getEscalationPlan(2, 'OPEN');
  assert.equal(openPlan[0].status, 'SENT');
  assert.equal(openPlan[1].status, 'ACTIVE');
  assert.equal(openPlan[2].status, 'QUEUED');

  const ackPlan = getEscalationPlan(2, 'ACKNOWLEDGED');
  assert.equal(ackPlan[0].status, 'SENT');
  assert.equal(ackPlan[1].status, 'SENT');
  assert.equal(ackPlan[2].status, 'HALTED');
});

test('estimateShelfLifeMargin & calculateMonthlyBilling return deterministic outputs', () => {
  const stable = estimateShelfLifeMargin(5.2, 8.0, 24);
  assert.equal(stable.remainingPct, 100);
  assert.equal(stable.riskLabel, 'STABLE');

  const risky = estimateShelfLifeMargin(18.0, 8.0, 48);
  assert.ok(risky.remainingPct < 90);

  const bill = calculateMonthlyBilling(25, 'PILOT_PRO', 5);
  assert.equal(bill.totalMonthlyUsd, 25 * 22 + 5 * 6);
  assert.equal(bill.annualDiscountedUsd, Math.round((25 * 22 + 5 * 6) * 12 * 0.85));
});
