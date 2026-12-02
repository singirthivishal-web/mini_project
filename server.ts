import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import {
  addAuditLog,
  db,
  getOverviewMetrics,
  ingestTelemetryRecord,
  initDatabase,
  listAlertRules,
  listAlerts,
  listAuditLogs,
  listDevices,
  listIntegrations,
  listReadings,
  listSites,
} from './src/server/db.ts';
import {
  DATA_FLOW_NODES,
  STARTUP_STAGES,
  STARTER_CODE_ARTIFACTS,
  TECHNICAL_ARCHITECTURE_SECTIONS,
} from './src/shared/blueprintArtifacts.ts';
import { calculateMKT, estimateShelfLifeMargin, summarizeExcursions } from './src/shared/coldchain.ts';

const PORT = 3000;

initDatabase();

const app = express();
app.use(express.json({ limit: '1mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastWs(eventType: string, data: unknown): void {
  const payload = JSON.stringify({ type: eventType, data, ts: new Date().toISOString() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      type: 'CONNECTED',
      data: { message: 'CryoGrid telemetry stream active' },
      ts: new Date().toISOString(),
    })
  );
});

// SSRF protection for outbound customer webhook testing
function isSafePublicHttpUrl(rawUrl: string): { safe: boolean; reason?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { safe: false, reason: 'Only http: and https: protocols are allowed.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return { safe: false, reason: 'Private, loopback, or metadata IP addresses are blocked.' };
    }
    return { safe: true };
  } catch {
    return { safe: false, reason: 'Invalid URL format.' };
  }
}

const IngestSchema = z.object({
  deviceId: z.string().min(2).max(64),
  ts: z.string().optional(),
  tempC: z.number().min(-150).max(100),
  probeC: z.number().min(-150).max(100).nullable().optional(),
  humidityPct: z.number().min(0).max(100).nullable().optional(),
  doorOpen: z.boolean().default(false),
  batteryMv: z.number().int().min(1500).max(6000).default(3800),
  rssiDbm: z.number().int().min(-140).max(0).default(-72),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  speedKmh: z.number().min(0).max(200).nullable().optional(),
  buffered: z.boolean().optional(),
});

const BatchIngestSchema = z.object({
  deviceId: z.string().min(2).max(64),
  readings: z.array(IngestSchema.omit({ deviceId: true })).min(1).max(100),
});

const CreateSiteSchema = z.object({
  name: z.string().min(2).max(120),
  location: z.string().min(2).max(120),
  assetType: z.enum([
    'PHARMA_COLD_ROOM',
    'WALK_IN_FREEZER',
    'ULTRA_LOW_FREEZER',
    'REFRIGERATED_TRUCK',
    'BLOOD_BANK',
  ]),
  productProfile: z.string().min(2).max(120),
  minTempC: z.number().min(-120).max(40),
  maxTempC: z.number().min(-110).max(60),
  maxHumidityPct: z.number().min(10).max(100).default(70),
  confirmDelayMin: z.number().int().min(0).max(60).default(5),
  criticalDeltaC: z.number().min(0.5).max(20).default(2.0),
});

const CreateDeviceSchema = z.object({
  id: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/),
  siteId: z.string().min(2),
  name: z.string().min(2).max(100),
  hardwareProfile: z.enum([
    'ESP32 + SHT31 (Wi-Fi)',
    'ESP32 + DS18B20 (Wi-Fi)',
    'STM32WL + PT100/MAX31865 (LoRaWAN)',
    'nRF52 + Glycol Probe (LoRaWAN + BLE)',
    '4G Cat-1 + NEO-M8 GPS (Vehicle Reefer)',
  ]),
  connectivity: z.enum(['Wi-Fi', 'LoRaWAN', '4G Cat-1', 'NB-IoT']),
});

const UpdateRuleSchema = z.object({
  minTempC: z.number().min(-120).max(40).optional(),
  maxTempC: z.number().min(-110).max(60).optional(),
  confirmDelayMin: z.number().int().min(0).max(60).optional(),
  criticalDeltaC: z.number().min(0.5).max(20).optional(),
  doorOpenMaxMin: z.number().int().min(1).max(120).optional(),
  lowBatteryMv: z.number().int().min(2000).max(4200).optional(),
  noDataTimeoutMin: z.number().int().min(1).max(240).optional(),
  enabled: z.boolean().optional(),
});

// REST API routes
app.get('/api/v1/health', (_req, res) => {
  res.json({ status: 'ok', service: 'cryogrid-api', timestamp: new Date().toISOString() });
});

app.get('/api/v1/bootstrap', (_req, res) => {
  res.json({
    overview: getOverviewMetrics(),
    sites: listSites(),
    devices: listDevices(),
    readings: listReadings({ limit: 300 }),
    rules: listAlertRules(),
    alerts: listAlerts(),
    integrations: listIntegrations(),
    auditLogs: listAuditLogs(50),
  });
});

app.get('/api/v1/overview', (_req, res) => {
  res.json(getOverviewMetrics());
});

app.get('/api/v1/sites', (_req, res) => {
  res.json({ sites: listSites() });
});

app.post('/api/v1/sites', (req, res) => {
  const parsed = CreateSiteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid site payload', details: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (d.minTempC >= d.maxTempC) {
    res.status(400).json({ error: 'minTempC must be strictly lower than maxTempC.' });
    return;
  }
  const id = `site-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO sites (id, name, location, asset_type, product_profile, min_temp_c, max_temp_c, max_humidity_pct, confirm_delay_min, critical_delta_c, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    d.name,
    d.location,
    d.assetType,
    d.productProfile,
    d.minTempC,
    d.maxTempC,
    d.maxHumidityPct,
    d.confirmDelayMin,
    d.criticalDeltaC,
    createdAt
  );

  db.prepare(
    `INSERT INTO alert_rules (id, site_id, name, min_temp_c, max_temp_c, confirm_delay_min, critical_delta_c, door_open_max_min, low_battery_mv, no_data_timeout_min, enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?, 10, 3300, 15, 1)`
  ).run(`rule-${id}`, id, `${d.name} · Primary Rule`, d.minTempC, d.maxTempC, d.confirmDelayMin, d.criticalDeltaC);

  addAuditLog({
    actor: 'Operations Admin',
    action: 'SITE_CREATED',
    targetType: 'RULE',
    targetId: id,
    details: `Provisioned cold-chain site ${d.name} (${d.minTempC}°C to ${d.maxTempC}°C).`,
  });

  const site = listSites().find((s) => s.id === id);
  broadcastWs('SITE_CREATED', site);
  res.status(201).json({ site });
});

app.get('/api/v1/devices', (_req, res) => {
  res.json({ devices: listDevices() });
});

app.post('/api/v1/devices', (req, res) => {
  const parsed = CreateDeviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid device payload', details: parsed.error.flatten() });
    return;
  }
  const data = parsed.data;
  const site = listSites().find((s) => s.id === data.siteId);
  if (!site) {
    res.status(404).json({ error: `Site ${data.siteId} not found.` });
    return;
  }
  const existing = listDevices().find((d) => d.id === data.id);
  if (existing) {
    res.status(409).json({ error: `Device ID ${data.id} already exists.` });
    return;
  }

  const rawKey = `cg_live_${crypto.randomBytes(12).toString('hex')}`;
  const apiKeyPreview = `${rawKey.slice(0, 12)}...${rawKey.slice(-4)}`;
  const siteSlug = site.id.replace(/^site-/, '');
  const mqttTopic = `cryogrid/prod/${siteSlug}/${data.id}/telemetry`;
  const initialTemp = Math.round(((site.minTempC + site.maxTempC) / 2) * 10) / 10;
  const nowIso = new Date().toISOString();
  const calDue = new Date(Date.now() + 180 * 86400_000).toISOString();

  db.prepare(
    `INSERT INTO devices (
      id, site_id, name, hardware_profile, connectivity, mqtt_topic, api_key_preview,
      fw_version, ota_status, battery_mv, rssi_dbm, last_seen_at, last_temp_c, last_humidity_pct,
      door_open, lat, lng, speed_kmh, calibration_due_at, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'v2.4.1-signed', 'UP_TO_DATE', 3920, -67, ?, ?, 49.0, 0, ?, ?, ?, ?, 'ONLINE')`
  ).run(
    data.id,
    data.siteId,
    data.name,
    data.hardwareProfile,
    data.connectivity,
    mqttTopic,
    apiKeyPreview,
    nowIso,
    initialTemp,
    site.assetType === 'REFRIGERATED_TRUCK' ? 19.076 : null,
    site.assetType === 'REFRIGERATED_TRUCK' ? 72.8777 : null,
    site.assetType === 'REFRIGERATED_TRUCK' ? 42 : null,
    calDue
  );

  // Seed initial baseline reading so charts immediately render
  ingestTelemetryRecord({
    deviceId: data.id,
    tempC: initialTemp,
    humidityPct: 49,
    doorOpen: false,
    batteryMv: 3920,
    rssiDbm: -67,
  });

  addAuditLog({
    actor: 'Hardware Provisioning Portal',
    action: 'DEVICE_PROVISIONED',
    targetType: 'DEVICE',
    targetId: data.id,
    details: `Provisioned ${data.hardwareProfile} on topic ${mqttTopic}.`,
  });

  const device = listDevices().find((d) => d.id === data.id)!;
  broadcastWs('DEVICE_PROVISIONED', device);
  res.status(201).json({ device, provisionedApiKey: rawKey });
});

app.post('/api/v1/devices/:id/ota', (req, res) => {
  const deviceId = req.params.id;
  const targetVersion = typeof req.body?.version === 'string' && req.body.version.trim() ? req.body.version.trim() : 'v2.5.0-signed';
  const simulateRollback = Boolean(req.body?.simulateRollback);

  const device = listDevices().find((d) => d.id === deviceId);
  if (!device) {
    res.status(404).json({ error: 'Device not found' });
    return;
  }

  const nextStatus = simulateRollback ? 'ROLLED_BACK' : 'VERIFIED';
  const nextVersion = simulateRollback ? device.fwVersion : targetVersion;

  db.prepare('UPDATE devices SET fw_version = ?, ota_status = ? WHERE id = ?').run(nextVersion, nextStatus, deviceId);

  addAuditLog({
    actor: 'OTA Release Manager',
    action: simulateRollback ? 'OTA_ROLLBACK_SAFE_BOOT' : 'OTA_DEPLOYED',
    targetType: 'OTA',
    targetId: deviceId,
    details: simulateRollback
      ? `Signed image ${targetVersion} failed watchdog check; ESP-IDF bootloader rolled back to ${device.fwVersion}.`
      : `Signed firmware ${targetVersion} verified and committed on ${deviceId}.`,
  });

  const updated = listDevices().find((d) => d.id === deviceId)!;
  broadcastWs('DEVICE_UPDATED', updated);
  res.json({ device: updated });
});

app.get('/api/v1/readings', (req, res) => {
  const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : undefined;
  const siteId = typeof req.query.siteId === 'string' ? req.query.siteId : undefined;
  const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 150;
  res.json({ readings: listReadings({ deviceId, siteId, limit: Number.isFinite(limit) ? limit : 150 }) });
});

app.post('/api/v1/ingest', (req, res) => {
  const parsed = IngestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid telemetry payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const result = ingestTelemetryRecord(parsed.data);
    broadcastWs('TELEMETRY_INGESTED', result);
    res.status(201).json(result);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Ingestion failed' });
  }
});

app.post('/api/v1/ingest/batch', (req, res) => {
  const parsed = BatchIngestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid batch backfill payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const results = parsed.data.readings.map((item) =>
      ingestTelemetryRecord({
        ...item,
        deviceId: parsed.data.deviceId,
        buffered: true,
      })
    );

    addAuditLog({
      actor: 'MQTT Backfill Consumer',
      action: 'OFFLINE_BACKFILL_INGESTED',
      targetType: 'DEVICE',
      targetId: parsed.data.deviceId,
      details: `Reconciled ${results.length} offline SPIFFS/flash readings into time-series store.`,
    });

    const latest = results[results.length - 1];
    broadcastWs('BATCH_BACKFILL', { deviceId: parsed.data.deviceId, count: results.length, latest });
    res.status(201).json({ count: results.length, latest });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Batch ingestion failed' });
  }
});

app.get('/api/v1/alerts', (_req, res) => {
  res.json({ alerts: listAlerts() });
});

app.post('/api/v1/alerts/:id/ack', (req, res) => {
  const alertId = req.params.id;
  const operatorName =
    typeof req.body?.operator === 'string' && req.body.operator.trim()
      ? req.body.operator.trim()
      : 'On-Shift Cold-Room Operator';

  const existing = listAlerts().find((a) => a.id === alertId);
  if (!existing) {
    res.status(404).json({ error: 'Alert not found' });
    return;
  }

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE alerts SET status = 'ACKNOWLEDGED', acknowledged_at = ?, acknowledged_by = ? WHERE id = ?`
  ).run(nowIso, operatorName, alertId);

  addAuditLog({
    actor: operatorName,
    action: 'ALERT_ACKNOWLEDGED',
    targetType: 'ALERT',
    targetId: alertId,
    details: `One-tap acknowledgement halted escalation chain at Step ${existing.escalationStep} (${existing.lastEscalatedChannel}).`,
  });

  const updated = listAlerts().find((a) => a.id === alertId)!;
  broadcastWs('ALERT_UPDATED', updated);
  res.json({ alert: updated });
});

app.post('/api/v1/alerts/:id/resolve', (req, res) => {
  const alertId = req.params.id;
  const existing = listAlerts().find((a) => a.id === alertId);
  if (!existing) {
    res.status(404).json({ error: 'Alert not found' });
    return;
  }
  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE alerts SET status = 'RESOLVED', resolved_at = ?, acknowledged_at = COALESCE(acknowledged_at, ?), acknowledged_by = COALESCE(acknowledged_by, ?) WHERE id = ?`
  ).run(nowIso, nowIso, 'QA Supervisor', alertId);

  // Restore device status if no remaining open alerts
  const openForDevice = db
    .prepare("SELECT COUNT(*) as cnt FROM alerts WHERE device_id = ? AND status = 'OPEN'")
    .get(existing.deviceId) as { cnt: number };
  if (openForDevice.cnt === 0) {
    db.prepare("UPDATE devices SET status = 'ONLINE' WHERE id = ?").run(existing.deviceId);
  }

  addAuditLog({
    actor: 'QA Supervisor',
    action: 'ALERT_RESOLVED',
    targetType: 'ALERT',
    targetId: alertId,
    details: `Marked ${alertId} resolved after temperature stabilization check.`,
  });

  const updated = listAlerts().find((a) => a.id === alertId)!;
  broadcastWs('ALERT_UPDATED', updated);
  res.json({ alert: updated });
});

app.post('/api/v1/alerts/:id/escalate', (req, res) => {
  const alertId = req.params.id;
  const existing = listAlerts().find((a) => a.id === alertId);
  if (!existing) {
    res.status(404).json({ error: 'Alert not found' });
    return;
  }
  if (existing.status !== 'OPEN') {
    res.status(400).json({ error: 'Only OPEN alerts can escalate.' });
    return;
  }
  const channels = ['SMS', 'WHATSAPP', 'VOICE', 'SECONDARY_CONTACT'] as const;
  const nextStep = Math.min(4, existing.escalationStep + 1);
  const nextChannel = channels[nextStep - 1];
  const nowIso = new Date().toISOString();

  db.prepare('UPDATE alerts SET escalation_step = ?, last_escalated_channel = ? WHERE id = ?').run(
    nextStep,
    nextChannel,
    alertId
  );

  if (nextChannel === 'WHATSAPP' || nextChannel === 'VOICE' || nextChannel === 'SMS') {
    db.prepare("UPDATE integrations SET last_dispatched_at = ?, last_status = 'DELIVERED' WHERE category = ?").run(
      nowIso,
      nextChannel
    );
  }

  addAuditLog({
    actor: 'Escalation Scheduler',
    action: 'ESCALATION_DISPATCHED',
    targetType: 'ALERT',
    targetId: alertId,
    details: `Escalated unacknowledged alert to Step ${nextStep}: ${nextChannel}.`,
  });

  const updated = listAlerts().find((a) => a.id === alertId)!;
  broadcastWs('ALERT_UPDATED', updated);
  res.json({ alert: updated });
});

app.get('/api/v1/rules', (_req, res) => {
  res.json({ rules: listAlertRules() });
});

app.patch('/api/v1/rules/:id', (req, res) => {
  const ruleId = req.params.id;
  const parsed = UpdateRuleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid rule update', details: parsed.error.flatten() });
    return;
  }

  const existing = listAlertRules().find((r) => r.id === ruleId);
  if (!existing) {
    res.status(404).json({ error: 'Rule not found' });
    return;
  }

  const next = { ...existing, ...parsed.data };
  if (next.minTempC >= next.maxTempC) {
    res.status(400).json({ error: 'Minimum temperature must be less than maximum temperature.' });
    return;
  }

  db.prepare(
    `UPDATE alert_rules
     SET min_temp_c = ?, max_temp_c = ?, confirm_delay_min = ?, critical_delta_c = ?,
         door_open_max_min = ?, low_battery_mv = ?, no_data_timeout_min = ?, enabled = ?
     WHERE id = ?`
  ).run(
    next.minTempC,
    next.maxTempC,
    next.confirmDelayMin,
    next.criticalDeltaC,
    next.doorOpenMaxMin,
    next.lowBatteryMv,
    next.noDataTimeoutMin,
    next.enabled ? 1 : 0,
    ruleId
  );

  // Sync primary site bounds
  db.prepare('UPDATE sites SET min_temp_c = ?, max_temp_c = ?, confirm_delay_min = ?, critical_delta_c = ? WHERE id = ?').run(
    next.minTempC,
    next.maxTempC,
    next.confirmDelayMin,
    next.criticalDeltaC,
    existing.siteId
  );

  addAuditLog({
    actor: 'QA Policy Admin',
    action: 'RULE_UPDATED',
    targetType: 'RULE',
    targetId: ruleId,
    details: `Updated threshold envelope to ${next.minTempC}°C – ${next.maxTempC}°C (${next.confirmDelayMin} min delay).`,
  });

  res.json({ rule: next });
});

app.get('/api/v1/integrations', (_req, res) => {
  res.json({ integrations: listIntegrations() });
});

app.patch('/api/v1/integrations/:id', (req, res) => {
  const id = req.params.id;
  const existing = listIntegrations().find((i) => i.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Integration channel not found' });
    return;
  }
  const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : existing.enabled;
  const endpointOrSender =
    typeof req.body?.endpointOrSender === 'string' && req.body.endpointOrSender.trim()
      ? req.body.endpointOrSender.trim()
      : existing.endpointOrSender;

  if ((existing.category === 'ERP' || existing.category === 'WEBHOOK' || existing.category === 'TEAM_CHAT') && endpointOrSender.startsWith('http')) {
    const check = isSafePublicHttpUrl(endpointOrSender);
    if (!check.safe) {
      res.status(400).json({ error: check.reason });
      return;
    }
  }

  db.prepare('UPDATE integrations SET enabled = ?, endpoint_or_sender = ? WHERE id = ?').run(
    enabled ? 1 : 0,
    endpointOrSender,
    id
  );

  addAuditLog({
    actor: 'Platform Admin',
    action: 'INTEGRATION_UPDATED',
    targetType: 'INTEGRATION',
    targetId: id,
    details: `${existing.provider} ${enabled ? 'enabled' : 'paused'} (${endpointOrSender}).`,
  });

  res.json({ integration: listIntegrations().find((i) => i.id === id) });
});

app.post('/api/v1/integrations/:id/test', (req, res) => {
  const id = req.params.id;
  const existing = listIntegrations().find((i) => i.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Integration channel not found' });
    return;
  }

  if (existing.endpointOrSender.startsWith('http')) {
    const check = isSafePublicHttpUrl(existing.endpointOrSender);
    if (!check.safe) {
      res.status(400).json({ error: check.reason });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  db.prepare("UPDATE integrations SET last_dispatched_at = ?, last_status = 'DELIVERED' WHERE id = ?").run(nowIso, id);

  addAuditLog({
    actor: 'Integration Test Bench',
    action: 'TEST_DISPATCH_SENT',
    targetType: 'INTEGRATION',
    targetId: id,
    details: `Dispatched signed test payload to ${existing.provider} (${existing.endpointOrSender}).`,
  });

  const latestAlert = listAlerts()[0];
  const siteName = latestAlert?.siteName ?? 'Mumbai Central Vaccine Vault';
  const tempText = latestAlert?.triggerTempC !== null && latestAlert?.triggerTempC !== undefined
    ? `${latestAlert.triggerTempC.toFixed(1)}C`
    : '10.6C';
  const limitText = latestAlert?.thresholdC !== null && latestAlert?.thresholdC !== undefined
    ? `${latestAlert.thresholdC}C`
    : '8.0C';
  const doorText = latestAlert?.doorCorrelated ? 'OPEN' : 'CLOSED';
  const alertId = latestAlert?.id ?? 'ALT-9042';
  const severityText = latestAlert?.severity ?? 'CRITICAL';

  const messageMap: Record<string, { dltTemplate?: string; renderedMessage: string }> = {
    SMS: {
      dltTemplate: 'CRYOGR ALERT: {#var#} at {#var#} is {#var#} (limit {#var#}). Door: {#var#}. Ack: {#var#} - CryoGrid',
      renderedMessage: `CRYOGR ALERT: ${severityText} at ${siteName} is ${tempText} (limit ${limitText}). Door: ${doorText}. Ref: ${alertId} - CryoGrid`,
    },
    WHATSAPP: {
      renderedMessage: `*[${severityText}] Cold-Chain Excursion (${alertId})*\nSite: ${siteName}\nMeasured: ${tempText} (Target max ${limitText})\nDoor Sensor: ${doorText}\nTap below to Acknowledge and stop voice escalation.`,
    },
    VOICE: {
      renderedMessage: `TTS IVR Script: "Urgent CryoGrid alert. ${siteName} is at ${tempText}, exceeding ${limitText}. Press 1 to acknowledge alarm ${alertId}."`,
    },
    EMAIL: {
      renderedMessage: `Subject: [CryoGrid Compliance] ${severityText} Excursion Summary — ${siteName} (${alertId})`,
    },
    TEAM_CHAT: {
      renderedMessage: `:rotating_light: *${severityText}* on *${siteName}* — ${tempText} (Limit ${limitText}) · Door ${doorText} · Ref \`${alertId}\``,
    },
    ERP: {
      renderedMessage: `{"action":"QUARANTINE_HOLD","alert_id":"${alertId}","site":"${siteName}","measured_c":"${tempText}","door":"${doorText}"}`,
    },
  };

  const preview = messageMap[existing.category] ?? {
    renderedMessage: `CryoGrid test event for ${siteName} (${alertId})`,
  };

  res.json({
    ok: true,
    dispatchedAt: nowIso,
    integration: listIntegrations().find((i) => i.id === id),
    samplePayload: {
      event: 'coldchain.excursion.test',
      provider: existing.provider,
      sender_or_endpoint: existing.endpointOrSender,
      template_id: existing.templateId,
      ...(preview.dltTemplate ? { dlt_template: preview.dltTemplate } : {}),
      rendered_message: preview.renderedMessage,
      signature: `sha256=${crypto.createHash('sha256').update(`${id}:${nowIso}`).digest('hex').slice(0, 24)}`,
    },
  });
});

app.get('/api/v1/reports/compliance', (req, res) => {
  const siteId = typeof req.query.siteId === 'string' ? req.query.siteId : undefined;
  const sites = listSites();
  const targetSite = (siteId ? sites.find((s) => s.id === siteId) : sites[0]) ?? sites[0];

  if (!targetSite) {
    res.status(404).json({ error: 'No sites available' });
    return;
  }

  const readings = listReadings({ siteId: targetSite.id, limit: 300 });
  const temps = readings.map((r) => r.tempC);
  const mktC = calculateMKT(temps);
  const excursion = summarizeExcursions(readings, targetSite.minTempC, targetSite.maxTempC, 10);
  const shelfLife = estimateShelfLifeMargin(mktC, targetSite.maxTempC, excursion.excursionMinutes / 60);
  const devices = listDevices().filter((d) => d.siteId === targetSite.id);
  const siteAlerts = listAlerts().filter((a) => a.siteId === targetSite.id);

  res.json({
    generatedAt: new Date().toISOString(),
    site: targetSite,
    mktC,
    excursion,
    shelfLife,
    devices,
    alerts: siteAlerts,
    readingsCount: readings.length,
    readings: readings.slice(-60),
  });
});

app.get('/api/v1/audit-logs', (_req, res) => {
  res.json({ auditLogs: listAuditLogs(80) });
});

app.get('/api/v1/blueprint', (_req, res) => {
  res.json({
    dataFlow: DATA_FLOW_NODES,
    stages: STARTUP_STAGES,
    architectureSections: TECHNICAL_ARCHITECTURE_SECTIONS,
    artifacts: STARTER_CODE_ARTIFACTS,
  });
});

// Gentle live telemetry ticker every 12 seconds to keep the live stream active
setInterval(() => {
  try {
    const devices = listDevices().filter((d) => d.status !== 'OFFLINE');
    if (devices.length === 0) return;
    const pick = devices[Math.floor(Date.now() / 12_000) % devices.length];
    const jitter = (Math.random() - 0.5) * 0.25;
    const nextTemp = Math.round((pick.lastTempC + jitter) * 100) / 100;
    const isTruck = pick.lat !== null && pick.speedKmh !== null;
    const nextLat = isTruck && pick.lat !== null ? Math.round((pick.lat - 0.002) * 10000) / 10000 : pick.lat;
    const nextLng = isTruck && pick.lng !== null ? Math.round((pick.lng + 0.003) * 10000) / 10000 : pick.lng;

    const result = ingestTelemetryRecord({
      deviceId: pick.id,
      tempC: nextTemp,
      humidityPct: pick.lastHumidityPct,
      doorOpen: pick.doorOpen,
      batteryMv: pick.batteryMv,
      rssiDbm: pick.rssiDbm,
      lat: nextLat,
      lng: nextLng,
      speedKmh: pick.speedKmh,
    });
    broadcastWs('TELEMETRY_INGESTED', result);
  } catch {
    // Ignore transient tick errors
  }
}, 12_000);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CryoGrid Cold-Chain Platform listening on http://localhost:${PORT}`);
  });
}

startServer();
