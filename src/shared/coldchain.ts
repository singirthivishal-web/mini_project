export type SeverityLevel = 'NOMINAL' | 'WARNING' | 'CRITICAL';

export type AssetType =
  | 'PHARMA_COLD_ROOM'
  | 'WALK_IN_FREEZER'
  | 'ULTRA_LOW_FREEZER'
  | 'REFRIGERATED_TRUCK'
  | 'BLOOD_BANK';

export type HardwareProfile =
  | 'ESP32 + SHT31 (Wi-Fi)'
  | 'ESP32 + DS18B20 (Wi-Fi)'
  | 'STM32WL + PT100/MAX31865 (LoRaWAN)'
  | 'nRF52 + Glycol Probe (LoRaWAN + BLE)'
  | '4G Cat-1 + NEO-M8 GPS (Vehicle Reefer)';

export type ConnectivityType = 'Wi-Fi' | 'LoRaWAN' | '4G Cat-1' | 'NB-IoT';

export type AlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

export type AlertKind =
  | 'TEMP_HIGH'
  | 'TEMP_LOW'
  | 'DOOR_OPEN_PROLONGED'
  | 'BATTERY_LOW'
  | 'NO_DATA'
  | 'SENSOR_DRIFT';

export interface Site {
  id: string;
  name: string;
  location: string;
  assetType: AssetType;
  productProfile: string;
  minTempC: number;
  maxTempC: number;
  maxHumidityPct: number;
  confirmDelayMin: number;
  criticalDeltaC: number;
  createdAt: string;
}

export interface Device {
  id: string;
  siteId: string;
  name: string;
  hardwareProfile: HardwareProfile;
  connectivity: ConnectivityType;
  mqttTopic: string;
  apiKeyPreview: string;
  fwVersion: string;
  otaStatus: 'UP_TO_DATE' | 'PENDING' | 'VERIFIED' | 'ROLLED_BACK';
  batteryMv: number;
  rssiDbm: number;
  lastSeenAt: string;
  lastTempC: number;
  lastHumidityPct: number | null;
  doorOpen: boolean;
  lat: number | null;
  lng: number | null;
  speedKmh: number | null;
  calibrationDueAt: string;
  status: 'ONLINE' | 'WARNING' | 'CRITICAL' | 'OFFLINE';
}

export interface TelemetryReading {
  id?: number;
  deviceId: string;
  siteId: string;
  ts: string;
  tempC: number;
  probeC: number | null;
  humidityPct: number | null;
  doorOpen: boolean;
  batteryMv: number;
  rssiDbm: number;
  lat: number | null;
  lng: number | null;
  buffered: boolean;
  severity: SeverityLevel;
}

export interface AlertRule {
  id: string;
  siteId: string;
  name: string;
  minTempC: number;
  maxTempC: number;
  confirmDelayMin: number;
  criticalDeltaC: number;
  doorOpenMaxMin: number;
  lowBatteryMv: number;
  noDataTimeoutMin: number;
  enabled: boolean;
}

export interface AlertRecord {
  id: string;
  siteId: string;
  siteName: string;
  deviceId: string;
  deviceName: string;
  kind: AlertKind;
  severity: SeverityLevel;
  status: AlertStatus;
  message: string;
  triggerTempC: number | null;
  thresholdC: number | null;
  doorCorrelated: boolean;
  escalationStep: number;
  lastEscalatedChannel: string;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  resolvedAt: string | null;
}

export interface IntegrationChannel {
  id: string;
  category: 'SMS' | 'WHATSAPP' | 'VOICE' | 'EMAIL' | 'TEAM_CHAT' | 'WEBHOOK' | 'ERP';
  provider: string;
  label: string;
  enabled: boolean;
  endpointOrSender: string;
  templateId: string;
  lastDispatchedAt: string | null;
  lastStatus: 'READY' | 'DELIVERED' | 'FAILED';
  notes: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  targetType: 'ALERT' | 'DEVICE' | 'RULE' | 'INTEGRATION' | 'REPORT' | 'OTA';
  targetId: string;
  details: string;
  createdAt: string;
}

// ICH Q1A / USP <1079> Mean Kinetic Temperature constants
const DELTA_H_KJ_MOL = 83.14472;
const GAS_CONSTANT_KJ_MOL_K = 0.008314472;
const DELTA_H_OVER_R = DELTA_H_KJ_MOL / GAS_CONSTANT_KJ_MOL_K; // 10000 K
const KELVIN_OFFSET = 273.15;

/**
 * Computes Mean Kinetic Temperature (MKT) in °C using the Haynes Arrhenius equation.
 */
export function calculateMKT(tempsC: number[]): number | null {
  const valid = tempsC.filter((t) => Number.isFinite(t) && t > -200 && t < 150);
  if (valid.length === 0) return null;

  let sumExp = 0;
  for (const tempC of valid) {
    const tempK = tempC + KELVIN_OFFSET;
    sumExp += Math.exp(-DELTA_H_OVER_R / tempK);
  }

  const avgExp = sumExp / valid.length;
  if (avgExp <= 0) return null;

  const mktK = DELTA_H_OVER_R / -Math.log(avgExp);
  const mktC = mktK - KELVIN_OFFSET;
  return Math.round(mktC * 100) / 100;
}

export interface TelemetryEvaluation {
  severity: SeverityLevel;
  breachKind: 'TEMP_HIGH' | 'TEMP_LOW' | null;
  deltaFromLimitC: number;
  batteryLow: boolean;
  weakSignal: boolean;
  doorCorrelated: boolean;
}

/**
 * Evaluates a single sensor telemetry reading against site thresholds and hardware health limits.
 */
export function evaluateTelemetryPoint(input: {
  tempC: number;
  minTempC: number;
  maxTempC: number;
  criticalDeltaC: number;
  doorOpen: boolean;
  batteryMv: number;
  rssiDbm: number;
  lowBatteryMv?: number;
}): TelemetryEvaluation {
  const lowBattThreshold = input.lowBatteryMv ?? 3300;
  const batteryLow = input.batteryMv < lowBattThreshold;
  const weakSignal = input.rssiDbm < -98;

  if (input.tempC > input.maxTempC) {
    const delta = Math.round((input.tempC - input.maxTempC) * 100) / 100;
    const severity: SeverityLevel = delta >= input.criticalDeltaC ? 'CRITICAL' : 'WARNING';
    return {
      severity,
      breachKind: 'TEMP_HIGH',
      deltaFromLimitC: delta,
      batteryLow,
      weakSignal,
      doorCorrelated: input.doorOpen,
    };
  }

  if (input.tempC < input.minTempC) {
    const delta = Math.round((input.minTempC - input.tempC) * 100) / 100;
    const severity: SeverityLevel = delta >= input.criticalDeltaC ? 'CRITICAL' : 'WARNING';
    return {
      severity,
      breachKind: 'TEMP_LOW',
      deltaFromLimitC: delta,
      batteryLow,
      weakSignal,
      doorCorrelated: input.doorOpen,
    };
  }

  return {
    severity: batteryLow ? 'WARNING' : 'NOMINAL',
    breachKind: null,
    deltaFromLimitC: 0,
    batteryLow,
    weakSignal,
    doorCorrelated: false,
  };
}

export interface ExcursionSummary {
  totalReadings: number;
  excursionReadings: number;
  excursionMinutes: number;
  longestStreakMinutes: number;
  peakTempC: number | null;
  minTempC: number | null;
  doorCorrelatedCount: number;
  equipmentDrivenCount: number;
  compliancePct: number;
}

/**
 * Aggregates excursion duration, peak extremes, and door-open correlation over ordered readings.
 */
export function summarizeExcursions(
  readings: Array<{ ts: string; tempC: number; doorOpen: boolean }>,
  minTempC: number,
  maxTempC: number,
  sampleIntervalMinutes = 5
): ExcursionSummary {
  if (readings.length === 0) {
    return {
      totalReadings: 0,
      excursionReadings: 0,
      excursionMinutes: 0,
      longestStreakMinutes: 0,
      peakTempC: null,
      minTempC: null,
      doorCorrelatedCount: 0,
      equipmentDrivenCount: 0,
      compliancePct: 100,
    };
  }

  const ordered = [...readings].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  let excursionReadings = 0;
  let doorCorrelatedCount = 0;
  let equipmentDrivenCount = 0;
  let currentStreak = 0;
  let longestStreak = 0;
  let peak = -Infinity;
  let min = Infinity;

  for (const r of ordered) {
    if (r.tempC > peak) peak = r.tempC;
    if (r.tempC < min) min = r.tempC;

    const isOut = r.tempC > maxTempC || r.tempC < minTempC;
    if (isOut) {
      excursionReadings += 1;
      currentStreak += 1;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
      if (r.doorOpen) {
        doorCorrelatedCount += 1;
      } else {
        equipmentDrivenCount += 1;
      }
    } else {
      currentStreak = 0;
    }
  }

  const compliancePct =
    Math.round(((ordered.length - excursionReadings) / ordered.length) * 1000) / 10;

  return {
    totalReadings: ordered.length,
    excursionReadings,
    excursionMinutes: excursionReadings * sampleIntervalMinutes,
    longestStreakMinutes: longestStreak * sampleIntervalMinutes,
    peakTempC: Math.round(peak * 100) / 100,
    minTempC: Math.round(min * 100) / 100,
    doorCorrelatedCount,
    equipmentDrivenCount,
    compliancePct,
  };
}

/**
 * Estimates remaining product shelf-life margin (%) using Q10 thermal degradation approximation.
 */
export function estimateShelfLifeMargin(
  mktC: number | null,
  idealMaxC: number,
  exposureHours: number
): { remainingPct: number; riskLabel: 'STABLE' | 'WATCH' | 'AT_RISK' } {
  if (mktC === null) return { remainingPct: 100, riskLabel: 'STABLE' };
  const excessDeg = Math.max(0, mktC - idealMaxC);
  if (excessDeg === 0) return { remainingPct: 100, riskLabel: 'STABLE' };

  // Q10 = 2 approximation: each +10°C doubles degradation rate
  const accelFactor = Math.pow(2, excessDeg / 10);
  const penalty = Math.min(95, Math.round(accelFactor * (exposureHours / 24) * 8 * 10) / 10);
  const remainingPct = Math.max(5, Math.round((100 - penalty) * 10) / 10);

  if (remainingPct < 80) return { remainingPct, riskLabel: 'AT_RISK' };
  if (remainingPct < 94) return { remainingPct, riskLabel: 'WATCH' };
  return { remainingPct, riskLabel: 'STABLE' };
}

export interface EscalationStepInfo {
  step: number;
  channel: 'SMS' | 'WHATSAPP' | 'VOICE' | 'SECONDARY_CONTACT';
  providerHint: string;
  delayMinutes: number;
  status: 'SENT' | 'ACTIVE' | 'QUEUED' | 'HALTED';
}

export function getEscalationPlan(currentStep: number, status: AlertStatus): EscalationStepInfo[] {
  const steps: Array<{
    step: number;
    channel: EscalationStepInfo['channel'];
    providerHint: string;
    delayMinutes: number;
  }> = [
    { step: 1, channel: 'SMS', providerHint: 'MSG91 / Twilio (DLT)', delayMinutes: 0 },
    { step: 2, channel: 'WHATSAPP', providerHint: 'WhatsApp Business API', delayMinutes: 5 },
    { step: 3, channel: 'VOICE', providerHint: 'Exotel / Twilio Voice', delayMinutes: 10 },
    { step: 4, channel: 'SECONDARY_CONTACT', providerHint: 'Facility QA Manager', delayMinutes: 15 },
  ];

  return steps.map((item) => {
    if (status !== 'OPEN') {
      return {
        ...item,
        status: item.step <= currentStep ? 'SENT' : 'HALTED',
      };
    }
    if (item.step < currentStep) return { ...item, status: 'SENT' };
    if (item.step === currentStep) return { ...item, status: 'ACTIVE' };
    return { ...item, status: 'QUEUED' };
  });
}

export interface BillingEstimate {
  tierName: string;
  perSensorMonthlyUsd: number;
  connectivityAddonUsd: number;
  totalMonthlyUsd: number;
  annualDiscountedUsd: number;
  includedFeatures: string[];
}

export function calculateMonthlyBilling(
  sensorCount: number,
  tier: 'MVP_LEAN' | 'PILOT_PRO' | 'TOP_END',
  cellularNodesCount: number
): BillingEstimate {
  const count = Math.max(1, Math.floor(sensorCount));
  const cellCount = Math.max(0, Math.min(count, Math.floor(cellularNodesCount)));

  const perSensorMap = {
    MVP_LEAN: 12,
    PILOT_PRO: 22,
    TOP_END: 38,
  } as const;

  const tierNames = {
    MVP_LEAN: 'Lean MVP (Wi-Fi + Mosquitto + SMS)',
    PILOT_PRO: 'Pilot Scale (LoRa + WhatsApp + PDF + PWA)',
    TOP_END: 'Enterprise Top-End (Multi-Tenant + ERP + Voice + ML)',
  } as const;

  const featuresMap = {
    MVP_LEAN: ['1-min telemetry', 'TimescaleDB 90-day retention', 'MSG91/Twilio SMS alerts', 'CSV export'],
    PILOT_PRO: [
      'LoRaWAN & offline backfill',
      'WhatsApp + Voice escalation',
      'Signed ICH/GDP PDF reports',
      'OTA firmware campaigns',
    ],
    TOP_END: [
      'Keycloak SSO & multi-tenancy',
      'Zoho/Tally/SAP ERP webhooks',
      'Predictive compressor analytics',
      '99.95% SLA + dedicated replicas',
    ],
  };

  const perSensorMonthlyUsd = perSensorMap[tier];
  const connectivityAddonUsd = cellCount * 6;
  const totalMonthlyUsd = count * perSensorMonthlyUsd + connectivityAddonUsd;
  const annualDiscountedUsd = Math.round(totalMonthlyUsd * 12 * 0.85);

  return {
    tierName: tierNames[tier],
    perSensorMonthlyUsd,
    connectivityAddonUsd,
    totalMonthlyUsd,
    annualDiscountedUsd,
    includedFeatures: featuresMap[tier],
  };
}
