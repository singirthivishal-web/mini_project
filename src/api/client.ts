import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  generateArchitectureMarkdown,
  type ArchitectureSection,
  type DATA_FLOW_NODES,
  type StackStage,
  type STARTER_CODE_ARTIFACTS,
} from '../shared/blueprintArtifacts';
import type {
  AlertRecord,
  AlertRule,
  AuditLogEntry,
  Device,
  IntegrationChannel,
  Site,
  TelemetryReading,
} from '../shared/coldchain';

export interface OverviewMetrics {
  totalSites: number;
  totalDevices: number;
  onlineDevices: number;
  openAlertsCount: number;
  criticalAlertsCount: number;
  compliancePct: number;
  siteMkts: Array<{ siteId: string; siteName: string; mktC: number | null }>;
}

export interface BootstrapPayload {
  overview: OverviewMetrics;
  sites: Site[];
  devices: Device[];
  readings: TelemetryReading[];
  rules: AlertRule[];
  alerts: AlertRecord[];
  integrations: IntegrationChannel[];
  auditLogs: AuditLogEntry[];
}

export interface ComplianceReportPayload {
  generatedAt: string;
  site: Site;
  mktC: number | null;
  excursion: {
    totalReadings: number;
    excursionReadings: number;
    excursionMinutes: number;
    longestStreakMinutes: number;
    peakTempC: number | null;
    minTempC: number | null;
    doorCorrelatedCount: number;
    equipmentDrivenCount: number;
    compliancePct: number;
  };
  shelfLife: {
    remainingPct: number;
    riskLabel: 'STABLE' | 'WATCH' | 'AT_RISK';
  };
  devices: Device[];
  alerts: AlertRecord[];
  readingsCount: number;
  readings: TelemetryReading[];
}

export interface BlueprintPayload {
  dataFlow: typeof DATA_FLOW_NODES;
  stages: StackStage[];
  architectureSections: ArchitectureSection[];
  artifacts: typeof STARTER_CODE_ARTIFACTS;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  return body as T;
}

export const api = {
  getBootstrap: () => requestJson<BootstrapPayload>('/api/v1/bootstrap'),
  getBlueprint: () => requestJson<BlueprintPayload>('/api/v1/blueprint'),
  getComplianceReport: (siteId: string) =>
    requestJson<ComplianceReportPayload>(`/api/v1/reports/compliance?siteId=${encodeURIComponent(siteId)}`),
  createSite: (payload: {
    name: string;
    location: string;
    assetType: Site['assetType'];
    productProfile: string;
    minTempC: number;
    maxTempC: number;
    confirmDelayMin: number;
    criticalDeltaC: number;
  }) => requestJson<{ site: Site }>('/api/v1/sites', { method: 'POST', body: JSON.stringify(payload) }),
  provisionDevice: (payload: {
    id: string;
    siteId: string;
    name: string;
    hardwareProfile: Device['hardwareProfile'];
    connectivity: Device['connectivity'];
  }) =>
    requestJson<{ device: Device; provisionedApiKey: string }>('/api/v1/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  triggerOta: (deviceId: string, version: string, simulateRollback: boolean) =>
    requestJson<{ device: Device }>(`/api/v1/devices/${encodeURIComponent(deviceId)}/ota`, {
      method: 'POST',
      body: JSON.stringify({ version, simulateRollback }),
    }),
  ingestTelemetry: (payload: {
    deviceId: string;
    tempC: number;
    humidityPct?: number | null;
    doorOpen: boolean;
    batteryMv: number;
    rssiDbm: number;
    lat?: number | null;
    lng?: number | null;
    buffered?: boolean;
  }) =>
    requestJson<{ reading: TelemetryReading; createdAlert: AlertRecord | null; device: Device }>('/api/v1/ingest', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  ingestBatchBackfill: (
    deviceId: string,
    readings: Array<{
      ts: string;
      tempC: number;
      humidityPct: number;
      doorOpen: boolean;
      batteryMv: number;
      rssiDbm: number;
    }>
  ) =>
    requestJson<{ count: number }>('/api/v1/ingest/batch', {
      method: 'POST',
      body: JSON.stringify({ deviceId, readings }),
    }),
  ackAlert: (alertId: string, operator: string) =>
    requestJson<{ alert: AlertRecord }>(`/api/v1/alerts/${encodeURIComponent(alertId)}/ack`, {
      method: 'POST',
      body: JSON.stringify({ operator }),
    }),
  resolveAlert: (alertId: string) =>
    requestJson<{ alert: AlertRecord }>(`/api/v1/alerts/${encodeURIComponent(alertId)}/resolve`, {
      method: 'POST',
    }),
  escalateAlert: (alertId: string) =>
    requestJson<{ alert: AlertRecord }>(`/api/v1/alerts/${encodeURIComponent(alertId)}/escalate`, {
      method: 'POST',
    }),
  updateRule: (ruleId: string, patch: Partial<AlertRule>) =>
    requestJson<{ rule: AlertRule }>(`/api/v1/rules/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  updateIntegration: (id: string, patch: { enabled?: boolean; endpointOrSender?: string }) =>
    requestJson<{ integration: IntegrationChannel }>(`/api/v1/integrations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  testIntegration: (id: string) =>
    requestJson<{ ok: boolean; dispatchedAt: string; integration: IntegrationChannel; samplePayload: unknown }>(
      `/api/v1/integrations/${encodeURIComponent(id)}/test`,
      { method: 'POST' }
    ),
};

export function exportCompliancePdf(report: ComplianceReportPayload): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('CryoGrid ICH / GDP Thermal Compliance Report', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Site: ${report.site.name} (${report.site.location})`, 14, 25);
  doc.text(`Product Profile: ${report.site.productProfile}`, 14, 30);
  doc.text(`Generated UTC: ${new Date(report.generatedAt).toISOString()}`, 14, 35);

  autoTable(doc, {
    startY: 42,
    head: [['Compliance Metric', 'Measured Value', 'Target / Note']],
    body: [
      ['Mean Kinetic Temperature (MKT)', report.mktC !== null ? `${report.mktC.toFixed(2)} °C` : 'N/A', `${report.site.minTempC}°C to ${report.site.maxTempC}°C`],
      ['In-Spec Compliance Rate', `${report.excursion.compliancePct.toFixed(1)}%`, `${report.excursion.totalReadings} verified samples`],
      ['Total Excursion Duration', `${report.excursion.excursionMinutes} min`, `Longest streak: ${report.excursion.longestStreakMinutes} min`],
      ['Temperature Extremes', `${report.excursion.minTempC ?? '-'}°C min / ${report.excursion.peakTempC ?? '-'}°C max`, 'Includes buffered backfills'],
      ['Excursion Root Cause Split', `${report.excursion.doorCorrelatedCount} door-open / ${report.excursion.equipmentDrivenCount} closed-door`, 'Reed-switch correlated'],
      ['Estimated Shelf-Life Margin', `${report.shelfLife.remainingPct}% (${report.shelfLife.riskLabel})`, 'Q10 kinetic model'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9 },
  });

  const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 95;

  autoTable(doc, {
    startY: afterSummaryY + 8,
    head: [['Device ID', 'Hardware Profile', 'Firmware', 'Battery', 'Calibration Due']],
    body: report.devices.map((d) => [
      d.id,
      d.hardwareProfile,
      d.fwVersion,
      `${d.batteryMv} mV`,
      d.calibrationDueAt.slice(0, 10),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59] },
    styles: { fontSize: 8.5 },
  });

  const afterDevicesY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;

  autoTable(doc, {
    startY: afterDevicesY + 8,
    head: [['Timestamp (UTC)', 'Device', 'Temp (°C)', 'Door', 'Severity', 'Source']],
    body: report.readings.slice(-20).map((r) => [
      r.ts.slice(0, 19).replace('T', ' '),
      r.deviceId,
      r.tempC.toFixed(2),
      r.doorOpen ? 'OPEN' : 'Closed',
      r.severity,
      r.buffered ? 'Flash Backfill' : 'Live MQTT',
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 8 },
  });

  doc.save(`cryogrid-compliance-${report.site.id}.pdf`);
}

export function exportReadingsCsv(siteName: string, readings: TelemetryReading[]): void {
  const headers = ['timestamp_utc', 'device_id', 'temp_c', 'humidity_pct', 'door_open', 'battery_mv', 'rssi_dbm', 'buffered', 'severity'];
  const rows = readings.map((r) =>
    [
      r.ts,
      r.deviceId,
      r.tempC.toFixed(2),
      r.humidityPct ?? '',
      r.doorOpen ? 'true' : 'false',
      r.batteryMv,
      r.rssiDbm,
      r.buffered ? 'true' : 'false',
      r.severity,
    ].join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cryogrid-${siteName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-telemetry.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadArchitectureMarkdown(): void {
  const md = generateArchitectureMarkdown();
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'CryoGrid_Technical_Architecture.md';
  a.click();
  URL.revokeObjectURL(url);
}
