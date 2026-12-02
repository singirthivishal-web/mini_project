import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  calculateMKT,
  evaluateTelemetryPoint,
  type AlertKind,
  type AlertRecord,
  type AlertRule,
  type AuditLogEntry,
  type Device,
  type IntegrationChannel,
  type Site,
  type TelemetryReading,
} from '../shared/coldchain.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'cryogrid.db');

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      product_profile TEXT NOT NULL,
      min_temp_c REAL NOT NULL,
      max_temp_c REAL NOT NULL,
      max_humidity_pct REAL NOT NULL,
      confirm_delay_min INTEGER NOT NULL DEFAULT 5,
      critical_delta_c REAL NOT NULL DEFAULT 2.0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      hardware_profile TEXT NOT NULL,
      connectivity TEXT NOT NULL,
      mqtt_topic TEXT NOT NULL UNIQUE,
      api_key_preview TEXT NOT NULL,
      fw_version TEXT NOT NULL,
      ota_status TEXT NOT NULL DEFAULT 'UP_TO_DATE',
      battery_mv INTEGER NOT NULL,
      rssi_dbm INTEGER NOT NULL,
      last_seen_at TEXT NOT NULL,
      last_temp_c REAL NOT NULL,
      last_humidity_pct REAL,
      door_open INTEGER NOT NULL DEFAULT 0,
      lat REAL,
      lng REAL,
      speed_kmh REAL,
      calibration_due_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ONLINE'
    );

    CREATE TABLE IF NOT EXISTS readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      ts TEXT NOT NULL,
      temp_c REAL NOT NULL,
      probe_c REAL,
      humidity_pct REAL,
      door_open INTEGER NOT NULL DEFAULT 0,
      battery_mv INTEGER NOT NULL,
      rssi_dbm INTEGER NOT NULL,
      lat REAL,
      lng REAL,
      buffered INTEGER NOT NULL DEFAULT 0,
      severity TEXT NOT NULL DEFAULT 'NOMINAL'
    );

    CREATE INDEX IF NOT EXISTS idx_readings_device_ts ON readings(device_id, ts DESC);
    CREATE INDEX IF NOT EXISTS idx_readings_site_ts ON readings(site_id, ts DESC);

    CREATE TABLE IF NOT EXISTS alert_rules (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      min_temp_c REAL NOT NULL,
      max_temp_c REAL NOT NULL,
      confirm_delay_min INTEGER NOT NULL DEFAULT 5,
      critical_delta_c REAL NOT NULL DEFAULT 2.0,
      door_open_max_min INTEGER NOT NULL DEFAULT 10,
      low_battery_mv INTEGER NOT NULL DEFAULT 3300,
      no_data_timeout_min INTEGER NOT NULL DEFAULT 15,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      message TEXT NOT NULL,
      trigger_temp_c REAL,
      threshold_c REAL,
      door_correlated INTEGER NOT NULL DEFAULT 0,
      escalation_step INTEGER NOT NULL DEFAULT 1,
      last_escalated_channel TEXT NOT NULL DEFAULT 'SMS',
      created_at TEXT NOT NULL,
      acknowledged_at TEXT,
      acknowledged_by TEXT,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS integrations (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      provider TEXT NOT NULL,
      label TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      endpoint_or_sender TEXT NOT NULL,
      template_id TEXT NOT NULL,
      last_dispatched_at TEXT,
      last_status TEXT NOT NULL DEFAULT 'READY',
      notes TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const siteCountRow = db.prepare('SELECT COUNT(*) as cnt FROM sites').get() as { cnt: number };
  if (siteCountRow.cnt === 0) {
    seedInitialData();
  }
}

function seedInitialData(): void {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const sites: Site[] = [
    {
      id: 'site-mum-pharma',
      name: 'Mumbai Central Vaccine Vault',
      location: 'Andheri East, Mumbai · Hub A',
      assetType: 'PHARMA_COLD_ROOM',
      productProfile: 'WHO PQS Biologics (2°C to 8°C)',
      minTempC: 2.0,
      maxTempC: 8.0,
      maxHumidityPct: 65,
      confirmDelayMin: 5,
      criticalDeltaC: 2.0,
      createdAt: iso(-30 * 86400_000),
    },
    {
      id: 'site-pun-freezer',
      name: 'Pune Dairy & Ice Cream Blast Room',
      location: 'Chakan MIDC, Pune · Bay 3',
      assetType: 'WALK_IN_FREEZER',
      productProfile: 'Deep Frozen (-24°C to -16°C)',
      minTempC: -24.0,
      maxTempC: -16.0,
      maxHumidityPct: 75,
      confirmDelayMin: 8,
      criticalDeltaC: 3.0,
      createdAt: iso(-25 * 86400_000),
    },
    {
      id: 'site-blr-ultralow',
      name: 'Bengaluru mRNA Ultra-Low Bank',
      location: 'Electronic City, Bengaluru · Lab 2',
      assetType: 'ULTRA_LOW_FREEZER',
      productProfile: 'Ultra-Low (-80°C to -65°C)',
      minTempC: -80.0,
      maxTempC: -65.0,
      maxHumidityPct: 50,
      confirmDelayMin: 3,
      criticalDeltaC: 4.0,
      createdAt: iso(-20 * 86400_000),
    },
    {
      id: 'site-fleet-mh04',
      name: 'Reefer Fleet MH-04-CR-8821',
      location: 'NH-48 Corridor (Mumbai -> Pune)',
      assetType: 'REFRIGERATED_TRUCK',
      productProfile: 'Chilled Produce & Pharma (2°C to 8°C)',
      minTempC: 2.0,
      maxTempC: 8.0,
      maxHumidityPct: 70,
      confirmDelayMin: 4,
      criticalDeltaC: 2.0,
      createdAt: iso(-14 * 86400_000),
    },
  ];

  const insertSite = db.prepare(`
    INSERT INTO sites (id, name, location, asset_type, product_profile, min_temp_c, max_temp_c, max_humidity_pct, confirm_delay_min, critical_delta_c, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const s of sites) {
    insertSite.run(
      s.id,
      s.name,
      s.location,
      s.assetType,
      s.productProfile,
      s.minTempC,
      s.maxTempC,
      s.maxHumidityPct,
      s.confirmDelayMin,
      s.criticalDeltaC,
      s.createdAt
    );
  }

  const devices: Device[] = [
    {
      id: 'CG-MUM-01',
      siteId: 'site-mum-pharma',
      name: 'Vault A · Glycol Core Probe',
      hardwareProfile: 'nRF52 + Glycol Probe (LoRaWAN + BLE)',
      connectivity: 'LoRaWAN',
      mqttTopic: 'cryogrid/pharma/mumbai-a/CG-MUM-01/telemetry',
      apiKeyPreview: 'cg_live_8f2a...91c4',
      fwVersion: 'v2.4.1-signed',
      otaStatus: 'UP_TO_DATE',
      batteryMv: 3620,
      rssiDbm: -74,
      lastSeenAt: iso(-45_000),
      lastTempC: 4.6,
      lastHumidityPct: 48.2,
      doorOpen: false,
      lat: 19.1136,
      lng: 72.8697,
      speedKmh: null,
      calibrationDueAt: iso(140 * 86400_000),
      status: 'ONLINE',
    },
    {
      id: 'CG-MUM-02',
      siteId: 'site-mum-pharma',
      name: 'Vault A · Loading Door Sensor',
      hardwareProfile: 'ESP32 + SHT31 (Wi-Fi)',
      connectivity: 'Wi-Fi',
      mqttTopic: 'cryogrid/pharma/mumbai-a/CG-MUM-02/telemetry',
      apiKeyPreview: 'cg_live_3d19...44e1',
      fwVersion: 'v2.4.1-signed',
      otaStatus: 'UP_TO_DATE',
      batteryMv: 3940,
      rssiDbm: -61,
      lastSeenAt: iso(-30_000),
      lastTempC: 9.4,
      lastHumidityPct: 58.0,
      doorOpen: true,
      lat: 19.1138,
      lng: 72.8701,
      speedKmh: null,
      calibrationDueAt: iso(95 * 86400_000),
      status: 'WARNING',
    },
    {
      id: 'CG-PUN-01',
      siteId: 'site-pun-freezer',
      name: 'Blast Bay 3 · Evaporator Return',
      hardwareProfile: 'ESP32 + DS18B20 (Wi-Fi)',
      connectivity: 'Wi-Fi',
      mqttTopic: 'cryogrid/dairy/pune-chakan/CG-PUN-01/telemetry',
      apiKeyPreview: 'cg_live_7b02...a71f',
      fwVersion: 'v2.3.8-signed',
      otaStatus: 'PENDING',
      batteryMv: 3810,
      rssiDbm: -68,
      lastSeenAt: iso(-60_000),
      lastTempC: -19.2,
      lastHumidityPct: 61.5,
      doorOpen: false,
      lat: 18.7606,
      lng: 73.8636,
      speedKmh: null,
      calibrationDueAt: iso(210 * 86400_000),
      status: 'ONLINE',
    },
    {
      id: 'CG-BLR-01',
      siteId: 'site-blr-ultralow',
      name: 'Cryo Chamber 2 · PT100 Probe',
      hardwareProfile: 'STM32WL + PT100/MAX31865 (LoRaWAN)',
      connectivity: 'LoRaWAN',
      mqttTopic: 'cryogrid/biologics/blr-ecity/CG-BLR-01/telemetry',
      apiKeyPreview: 'cg_live_5c88...12d0',
      fwVersion: 'v2.4.1-signed',
      otaStatus: 'VERIFIED',
      batteryMv: 3180,
      rssiDbm: -86,
      lastSeenAt: iso(-90_000),
      lastTempC: -72.4,
      lastHumidityPct: 31.0,
      doorOpen: false,
      lat: 12.8452,
      lng: 77.6602,
      speedKmh: null,
      calibrationDueAt: iso(42 * 86400_000),
      status: 'WARNING',
    },
    {
      id: 'CG-TRK-8821',
      siteId: 'site-fleet-mh04',
      name: 'Reefer Box #1 · MH-04-CR-8821',
      hardwareProfile: '4G Cat-1 + NEO-M8 GPS (Vehicle Reefer)',
      connectivity: '4G Cat-1',
      mqttTopic: 'cryogrid/fleet/nh48/CG-TRK-8821/telemetry',
      apiKeyPreview: 'cg_live_9e41...f80b',
      fwVersion: 'v2.4.0-signed',
      otaStatus: 'UP_TO_DATE',
      batteryMv: 4120,
      rssiDbm: -79,
      lastSeenAt: iso(-20_000),
      lastTempC: 10.6,
      lastHumidityPct: 54.4,
      doorOpen: false,
      lat: 18.7557,
      lng: 73.4091,
      speedKmh: 58.4,
      calibrationDueAt: iso(118 * 86400_000),
      status: 'CRITICAL',
    },
  ];

  const insertDevice = db.prepare(`
    INSERT INTO devices (
      id, site_id, name, hardware_profile, connectivity, mqtt_topic, api_key_preview,
      fw_version, ota_status, battery_mv, rssi_dbm, last_seen_at, last_temp_c, last_humidity_pct,
      door_open, lat, lng, speed_kmh, calibration_due_at, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const d of devices) {
    insertDevice.run(
      d.id,
      d.siteId,
      d.name,
      d.hardwareProfile,
      d.connectivity,
      d.mqttTopic,
      d.apiKeyPreview,
      d.fwVersion,
      d.otaStatus,
      d.batteryMv,
      d.rssiDbm,
      d.lastSeenAt,
      d.lastTempC,
      d.lastHumidityPct,
      d.doorOpen ? 1 : 0,
      d.lat,
      d.lng,
      d.speedKmh,
      d.calibrationDueAt,
      d.status
    );
  }

  // Generate 36 deterministic readings over the last 6 hours (10-min intervals) for each device
  const insertReading = db.prepare(`
    INSERT INTO readings (device_id, site_id, ts, temp_c, probe_c, humidity_pct, door_open, battery_mv, rssi_dbm, lat, lng, buffered, severity)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const siteMap = new Map(sites.map((s) => [s.id, s]));
  for (const d of devices) {
    const site = siteMap.get(d.siteId)!;
    const baseTemp =
      d.id === 'CG-MUM-01'
        ? 4.6
        : d.id === 'CG-MUM-02'
          ? 5.2
          : d.id === 'CG-PUN-01'
            ? -19.5
            : d.id === 'CG-BLR-01'
              ? -72.6
              : 4.8;

    for (let i = 35; i >= 0; i--) {
      const offsetMs = -i * 10 * 60_000;
      const wave = Math.sin(i * 0.45) * 0.6;
      let tempC = Math.round((baseTemp + wave) * 100) / 100;
      let doorOpen = false;
      let buffered = false;

      // Realistic cold-chain events near the latest points
      if (d.id === 'CG-MUM-02' && i <= 2) {
        doorOpen = true;
        tempC = 8.4 + (2 - i) * 0.5;
      } else if (d.id === 'CG-TRK-8821' && i <= 3) {
        tempC = 8.7 + (3 - i) * 0.65; // compressor fault on highway
      } else if (d.id === 'CG-PUN-01' && i >= 16 && i <= 18) {
        tempC = -15.4; // brief defrost spike
      } else if (d.id === 'CG-TRK-8821' && i >= 12 && i <= 15) {
        buffered = true; // tunnel offline backfill
      }

      const evalRes = evaluateTelemetryPoint({
        tempC,
        minTempC: site.minTempC,
        maxTempC: site.maxTempC,
        criticalDeltaC: site.criticalDeltaC,
        doorOpen,
        batteryMv: d.batteryMv,
        rssiDbm: d.rssiDbm,
      });

      const lat = d.lat !== null ? (d.id === 'CG-TRK-8821' ? 19.04 - (35 - i) * 0.008 : d.lat) : null;
      const lng = d.lng !== null ? (d.id === 'CG-TRK-8821' ? 73.02 + (35 - i) * 0.011 : d.lng) : null;

      insertReading.run(
        d.id,
        d.siteId,
        iso(offsetMs),
        tempC,
        Math.round((tempC - 0.3) * 100) / 100,
        d.lastHumidityPct,
        doorOpen ? 1 : 0,
        d.batteryMv,
        d.rssiDbm,
        lat,
        lng,
        buffered ? 1 : 0,
        evalRes.severity
      );
    }
  }

  const insertRule = db.prepare(`
    INSERT INTO alert_rules (id, site_id, name, min_temp_c, max_temp_c, confirm_delay_min, critical_delta_c, door_open_max_min, low_battery_mv, no_data_timeout_min, enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  for (const s of sites) {
    insertRule.run(
      `rule-${s.id}`,
      s.id,
      `${s.name} · Primary Compliance Envelope`,
      s.minTempC,
      s.maxTempC,
      s.confirmDelayMin,
      s.criticalDeltaC,
      10,
      3300,
      15
    );
  }

  const insertAlert = db.prepare(`
    INSERT INTO alerts (id, site_id, device_id, kind, severity, status, message, trigger_temp_c, threshold_c, door_correlated, escalation_step, last_escalated_channel, created_at, acknowledged_at, acknowledged_by, resolved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAlert.run(
    'ALT-9042',
    'site-fleet-mh04',
    'CG-TRK-8821',
    'TEMP_HIGH',
    'CRITICAL',
    'OPEN',
    'Reefer cargo exceeded 8.0°C ceiling for 20 min with doors closed (possible compressor trip near Lonavala).',
    10.6,
    8.0,
    0,
    2,
    'WHATSAPP',
    iso(-20 * 60_000),
    null,
    null,
    null
  );

  insertAlert.run(
    'ALT-9041',
    'site-mum-pharma',
    'CG-MUM-02',
    'DOOR_OPEN_PROLONGED',
    'WARNING',
    'OPEN',
    'Loading bay door open >10 min; temperature rose to 9.4°C during pallet staging.',
    9.4,
    8.0,
    1,
    1,
    'SMS',
    iso(-12 * 60_000),
    null,
    null,
    null
  );

  insertAlert.run(
    'ALT-9039',
    'site-blr-ultralow',
    'CG-BLR-01',
    'BATTERY_LOW',
    'WARNING',
    'ACKNOWLEDGED',
    'LoRaWAN node battery dropped to 3,180 mV inside -72°C chamber; schedule Li-SOCl2 cell swap.',
    -72.4,
    -65.0,
    0,
    1,
    'SMS',
    iso(-4 * 3600_000),
    iso(-3.5 * 3600_000),
    'Priya Nair (Facility QA)',
    null
  );

  const integrations: IntegrationChannel[] = [
    {
      id: 'int-sms-msg91',
      category: 'SMS',
      provider: 'MSG91 (TRAI DLT Registered)',
      label: 'Primary SMS Escalation (Step 1)',
      enabled: true,
      endpointOrSender: 'CRYOGR',
      templateId: 'DLT_1107169982410023',
      lastDispatchedAt: iso(-12 * 60_000),
      lastStatus: 'DELIVERED',
      notes: 'Sender ID + template registered under TRAI DLT for <5s delivery.',
    },
    {
      id: 'int-wa-gupshup',
      category: 'WHATSAPP',
      provider: 'WhatsApp Business API (Gupshup)',
      label: 'WhatsApp Interactive Alert (Step 2)',
      enabled: true,
      endpointOrSender: '+91-22-4890-2100',
      templateId: 'cryo_excursion_ack_v2',
      lastDispatchedAt: iso(-8 * 60_000),
      lastStatus: 'DELIVERED',
      notes: 'Dispatches interactive Acknowledge / View Chart quick-reply template at T+5m.',
    },
    {
      id: 'int-voice-exotel',
      category: 'VOICE',
      provider: 'Exotel Programmable Voice',
      label: 'Automated Wake-Up Call (Step 3)',
      enabled: true,
      endpointOrSender: '+91-80-6191-4400',
      templateId: 'tts_critical_excursion_ivr',
      lastDispatchedAt: null,
      lastStatus: 'READY',
      notes: 'Triggers IVR press-1-to-acknowledge call if unacknowledged after 10 minutes.',
    },
    {
      id: 'int-email-ses',
      category: 'EMAIL',
      provider: 'AWS SES',
      label: 'Daily MKT Digest & PDF Reports',
      enabled: true,
      endpointOrSender: 'compliance@cryogrid.io',
      templateId: 'gdp_daily_summary',
      lastDispatchedAt: iso(-6 * 3600_000),
      lastStatus: 'DELIVERED',
      notes: 'Sends signed 24h compliance PDF & audit trail to QA leadership.',
    },
    {
      id: 'int-slack-ops',
      category: 'TEAM_CHAT',
      provider: 'Slack Incoming Webhook',
      label: '#cold-chain-ops Channel',
      enabled: true,
      endpointOrSender: 'https://hooks.slack.com/services/demo-cryogrid',
      templateId: 'block_kit_alert_v1',
      lastDispatchedAt: iso(-20 * 60_000),
      lastStatus: 'DELIVERED',
      notes: 'Real-time alert mirror for warehouse shift supervisors.',
    },
    {
      id: 'int-erp-zoho',
      category: 'ERP',
      provider: 'Zoho Inventory / TallyPrime Connector',
      label: 'Lot Quarantine Webhook',
      enabled: true,
      endpointOrSender: 'https://api.example.com/erp/quarantine-lot',
      templateId: 'hmac_sha256_v1',
      lastDispatchedAt: null,
      lastStatus: 'READY',
      notes: 'Flags impacted vaccine/food batch lots in customer ERP on critical breach.',
    },
  ];

  const insertInt = db.prepare(`
    INSERT INTO integrations (id, category, provider, label, enabled, endpoint_or_sender, template_id, last_dispatched_at, last_status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const ch of integrations) {
    insertInt.run(
      ch.id,
      ch.category,
      ch.provider,
      ch.label,
      ch.enabled ? 1 : 0,
      ch.endpointOrSender,
      ch.templateId,
      ch.lastDispatchedAt,
      ch.lastStatus,
      ch.notes
    );
  }

  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (id, actor, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertAudit.run(
    'AUD-1001',
    'System Ingestion Worker',
    'BACKFILL_COMMITTED',
    'DEVICE',
    'CG-TRK-8821',
    'Committed 4 buffered offline SPIFFS readings after cellular reconnection on NH-48.',
    iso(-90 * 60_000)
  );
  insertAudit.run(
    'AUD-1002',
    'Priya Nair (Facility QA)',
    'ALERT_ACKNOWLEDGED',
    'ALERT',
    'ALT-9039',
    'Acknowledged low battery warning (3,180 mV) on CG-BLR-01; replacement Li-SOCl2 cell scheduled.',
    iso(-3.5 * 3600_000)
  );
}

export function addAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): AuditLogEntry {
  const id = `AUD-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString().slice(-3)}`;
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO audit_logs (id, actor, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, entry.actor, entry.action, entry.targetType, entry.targetId, entry.details, createdAt);
  return { id, createdAt, ...entry };
}

export function listSites(): Site[] {
  const rows = db.prepare('SELECT * FROM sites ORDER BY created_at ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    location: String(r.location),
    assetType: r.asset_type as Site['assetType'],
    productProfile: String(r.product_profile),
    minTempC: Number(r.min_temp_c),
    maxTempC: Number(r.max_temp_c),
    maxHumidityPct: Number(r.max_humidity_pct),
    confirmDelayMin: Number(r.confirm_delay_min),
    criticalDeltaC: Number(r.critical_delta_c),
    createdAt: String(r.created_at),
  }));
}

export function listDevices(): Device[] {
  const rows = db.prepare('SELECT * FROM devices ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    siteId: String(r.site_id),
    name: String(r.name),
    hardwareProfile: r.hardware_profile as Device['hardwareProfile'],
    connectivity: r.connectivity as Device['connectivity'],
    mqttTopic: String(r.mqtt_topic),
    apiKeyPreview: String(r.api_key_preview),
    fwVersion: String(r.fw_version),
    otaStatus: r.ota_status as Device['otaStatus'],
    batteryMv: Number(r.battery_mv),
    rssiDbm: Number(r.rssi_dbm),
    lastSeenAt: String(r.last_seen_at),
    lastTempC: Number(r.last_temp_c),
    lastHumidityPct: r.last_humidity_pct === null ? null : Number(r.last_humidity_pct),
    doorOpen: Boolean(r.door_open),
    lat: r.lat === null ? null : Number(r.lat),
    lng: r.lng === null ? null : Number(r.lng),
    speedKmh: r.speed_kmh === null ? null : Number(r.speed_kmh),
    calibrationDueAt: String(r.calibration_due_at),
    status: r.status as Device['status'],
  }));
}

export function listReadings(opts: { deviceId?: string; siteId?: string; limit?: number }): TelemetryReading[] {
  const limit = Math.min(500, Math.max(10, opts.limit ?? 120));
  let sql = 'SELECT * FROM readings';
  const params: Array<string | number> = [];

  if (opts.deviceId) {
    sql += ' WHERE device_id = ?';
    params.push(opts.deviceId);
  } else if (opts.siteId) {
    sql += ' WHERE site_id = ?';
    params.push(opts.siteId);
  }
  sql += ' ORDER BY ts DESC LIMIT ?';
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  return rows
    .map((r) => ({
      id: Number(r.id),
      deviceId: String(r.device_id),
      siteId: String(r.site_id),
      ts: String(r.ts),
      tempC: Number(r.temp_c),
      probeC: r.probe_c === null ? null : Number(r.probe_c),
      humidityPct: r.humidity_pct === null ? null : Number(r.humidity_pct),
      doorOpen: Boolean(r.door_open),
      batteryMv: Number(r.battery_mv),
      rssiDbm: Number(r.rssi_dbm),
      lat: r.lat === null ? null : Number(r.lat),
      lng: r.lng === null ? null : Number(r.lng),
      buffered: Boolean(r.buffered),
      severity: r.severity as TelemetryReading['severity'],
    }))
    .reverse();
}

export function listAlertRules(): AlertRule[] {
  const rows = db.prepare('SELECT * FROM alert_rules ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    siteId: String(r.site_id),
    name: String(r.name),
    minTempC: Number(r.min_temp_c),
    maxTempC: Number(r.max_temp_c),
    confirmDelayMin: Number(r.confirm_delay_min),
    criticalDeltaC: Number(r.critical_delta_c),
    doorOpenMaxMin: Number(r.door_open_max_min),
    lowBatteryMv: Number(r.low_battery_mv),
    noDataTimeoutMin: Number(r.no_data_timeout_min),
    enabled: Boolean(r.enabled),
  }));
}

export function listAlerts(): AlertRecord[] {
  const rows = db
    .prepare(
      `SELECT a.*, s.name AS site_name, d.name AS device_name
       FROM alerts a
       JOIN sites s ON a.site_id = s.id
       JOIN devices d ON a.device_id = d.id
       ORDER BY CASE a.status WHEN 'OPEN' THEN 0 WHEN 'ACKNOWLEDGED' THEN 1 ELSE 2 END, a.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    siteId: String(r.site_id),
    siteName: String(r.site_name),
    deviceId: String(r.device_id),
    deviceName: String(r.device_name),
    kind: r.kind as AlertKind,
    severity: r.severity as AlertRecord['severity'],
    status: r.status as AlertRecord['status'],
    message: String(r.message),
    triggerTempC: r.trigger_temp_c === null ? null : Number(r.trigger_temp_c),
    thresholdC: r.threshold_c === null ? null : Number(r.threshold_c),
    doorCorrelated: Boolean(r.door_correlated),
    escalationStep: Number(r.escalation_step),
    lastEscalatedChannel: String(r.last_escalated_channel),
    createdAt: String(r.created_at),
    acknowledgedAt: r.acknowledged_at === null ? null : String(r.acknowledged_at),
    acknowledgedBy: r.acknowledged_by === null ? null : String(r.acknowledged_by),
    resolvedAt: r.resolved_at === null ? null : String(r.resolved_at),
  }));
}

export function listIntegrations(): IntegrationChannel[] {
  const rows = db.prepare('SELECT * FROM integrations ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    category: r.category as IntegrationChannel['category'],
    provider: String(r.provider),
    label: String(r.label),
    enabled: Boolean(r.enabled),
    endpointOrSender: String(r.endpoint_or_sender),
    templateId: String(r.template_id),
    lastDispatchedAt: r.last_dispatched_at === null ? null : String(r.last_dispatched_at),
    lastStatus: r.last_status as IntegrationChannel['lastStatus'],
    notes: String(r.notes),
  }));
}

export function listAuditLogs(limit = 60): AuditLogEntry[] {
  const rows = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    actor: String(r.actor),
    action: String(r.action),
    targetType: r.target_type as AuditLogEntry['targetType'],
    targetId: String(r.target_id),
    details: String(r.details),
    createdAt: String(r.created_at),
  }));
}

export function ingestTelemetryRecord(payload: {
  deviceId: string;
  ts?: string;
  tempC: number;
  probeC?: number | null;
  humidityPct?: number | null;
  doorOpen: boolean;
  batteryMv: number;
  rssiDbm: number;
  lat?: number | null;
  lng?: number | null;
  speedKmh?: number | null;
  buffered?: boolean;
}): { reading: TelemetryReading; createdAlert: AlertRecord | null; device: Device } {
  const deviceRow = db.prepare('SELECT * FROM devices WHERE id = ?').get(payload.deviceId) as
    | Record<string, unknown>
    | undefined;
  if (!deviceRow) {
    throw new Error(`Unknown device_id: ${payload.deviceId}`);
  }

  const siteId = String(deviceRow.site_id);
  const siteRow = db.prepare('SELECT * FROM sites WHERE id = ?').get(siteId) as Record<string, unknown>;
  const ruleRow = db.prepare('SELECT * FROM alert_rules WHERE site_id = ? AND enabled = 1 LIMIT 1').get(siteId) as
    | Record<string, unknown>
    | undefined;

  const minTempC = ruleRow ? Number(ruleRow.min_temp_c) : Number(siteRow.min_temp_c);
  const maxTempC = ruleRow ? Number(ruleRow.max_temp_c) : Number(siteRow.max_temp_c);
  const criticalDeltaC = ruleRow ? Number(ruleRow.critical_delta_c) : Number(siteRow.critical_delta_c);
  const lowBatteryMv = ruleRow ? Number(ruleRow.low_battery_mv) : 3300;

  const evaluation = evaluateTelemetryPoint({
    tempC: payload.tempC,
    minTempC,
    maxTempC,
    criticalDeltaC,
    doorOpen: payload.doorOpen,
    batteryMv: payload.batteryMv,
    rssiDbm: payload.rssiDbm,
    lowBatteryMv,
  });

  const ts = payload.ts ?? new Date().toISOString();
  const lat = payload.lat ?? (deviceRow.lat === null ? null : Number(deviceRow.lat));
  const lng = payload.lng ?? (deviceRow.lng === null ? null : Number(deviceRow.lng));
  const speedKmh = payload.speedKmh ?? (deviceRow.speed_kmh === null ? null : Number(deviceRow.speed_kmh));

  const insertResult = db
    .prepare(
      `INSERT INTO readings (device_id, site_id, ts, temp_c, probe_c, humidity_pct, door_open, battery_mv, rssi_dbm, lat, lng, buffered, severity)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      payload.deviceId,
      siteId,
      ts,
      payload.tempC,
      payload.probeC ?? null,
      payload.humidityPct ?? null,
      payload.doorOpen ? 1 : 0,
      payload.batteryMv,
      payload.rssiDbm,
      lat,
      lng,
      payload.buffered ? 1 : 0,
      evaluation.severity
    );

  const deviceStatus =
    evaluation.severity === 'CRITICAL'
      ? 'CRITICAL'
      : evaluation.severity === 'WARNING'
        ? 'WARNING'
        : 'ONLINE';

  db.prepare(
    `UPDATE devices
     SET last_seen_at = ?, last_temp_c = ?, last_humidity_pct = ?, door_open = ?,
         battery_mv = ?, rssi_dbm = ?, lat = ?, lng = ?, speed_kmh = ?, status = ?
     WHERE id = ?`
  ).run(
    ts,
    payload.tempC,
    payload.humidityPct ?? null,
    payload.doorOpen ? 1 : 0,
    payload.batteryMv,
    payload.rssiDbm,
    lat,
    lng,
    speedKmh,
    deviceStatus,
    payload.deviceId
  );

  let createdAlert: AlertRecord | null = null;
  if (evaluation.breachKind || evaluation.batteryLow) {
    const existingOpen = db
      .prepare("SELECT id FROM alerts WHERE device_id = ? AND status = 'OPEN' LIMIT 1")
      .get(payload.deviceId) as { id: string } | undefined;

    if (!existingOpen) {
      const alertId = `ALT-${Math.floor(1000 + Math.random() * 9000)}`;
      const kind: AlertKind = evaluation.breachKind
        ? payload.doorOpen
          ? 'DOOR_OPEN_PROLONGED'
          : evaluation.breachKind
        : 'BATTERY_LOW';
      const threshold =
        evaluation.breachKind === 'TEMP_HIGH'
          ? maxTempC
          : evaluation.breachKind === 'TEMP_LOW'
            ? minTempC
            : lowBatteryMv;

      const message =
        kind === 'DOOR_OPEN_PROLONGED'
          ? `${String(deviceRow.name)} reached ${payload.tempC.toFixed(1)}°C while door reed switch is OPEN (ceiling ${maxTempC}°C).`
          : kind === 'TEMP_HIGH'
            ? `${String(deviceRow.name)} breached ceiling at ${payload.tempC.toFixed(1)}°C (limit ${maxTempC}°C) with door closed.`
            : kind === 'TEMP_LOW'
              ? `${String(deviceRow.name)} dropped below floor at ${payload.tempC.toFixed(1)}°C (limit ${minTempC}°C).`
              : `${String(deviceRow.name)} battery low at ${payload.batteryMv} mV (threshold ${lowBatteryMv} mV).`;

      db.prepare(
        `INSERT INTO alerts (id, site_id, device_id, kind, severity, status, message, trigger_temp_c, threshold_c, door_correlated, escalation_step, last_escalated_channel, created_at)
         VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, 1, 'SMS', ?)`
      ).run(
        alertId,
        siteId,
        payload.deviceId,
        kind,
        evaluation.severity,
        message,
        payload.tempC,
        threshold,
        payload.doorOpen ? 1 : 0,
        ts
      );

      db.prepare(`UPDATE integrations SET last_dispatched_at = ?, last_status = 'DELIVERED' WHERE category = 'SMS'`).run(
        ts
      );

      addAuditLog({
        actor: 'Rules & Escalation Engine',
        action: 'ALERT_TRIGGERED',
        targetType: 'ALERT',
        targetId: alertId,
        details: `${evaluation.severity} ${kind} dispatched via SMS (MSG91/Twilio DLT): ${message}`,
      });

      const allAlerts = listAlerts();
      createdAlert = allAlerts.find((a) => a.id === alertId) ?? null;
    }
  }

  const updatedDevice = listDevices().find((d) => d.id === payload.deviceId)!;
  const reading: TelemetryReading = {
    id: Number(insertResult.lastInsertRowid),
    deviceId: payload.deviceId,
    siteId,
    ts,
    tempC: payload.tempC,
    probeC: payload.probeC ?? null,
    humidityPct: payload.humidityPct ?? null,
    doorOpen: payload.doorOpen,
    batteryMv: payload.batteryMv,
    rssiDbm: payload.rssiDbm,
    lat,
    lng,
    buffered: Boolean(payload.buffered),
    severity: evaluation.severity,
  };

  return { reading, createdAlert, device: updatedDevice };
}

export function getOverviewMetrics() {
  const sites = listSites();
  const devices = listDevices();
  const alerts = listAlerts();
  const readings = listReadings({ limit: 300 });

  const openAlerts = alerts.filter((a) => a.status === 'OPEN');
  const criticalCount = openAlerts.filter((a) => a.severity === 'CRITICAL').length;
  const onlineDevices = devices.filter((d) => d.status !== 'OFFLINE').length;
  const siteMkts = sites.map((site) => {
    const siteTemps = readings.filter((r) => r.siteId === site.id).map((r) => r.tempC);
    return {
      siteId: site.id,
      siteName: site.name,
      mktC: calculateMKT(siteTemps),
    };
  });

  const avgCompliance =
    readings.length === 0
      ? 100
      : Math.round((readings.filter((r) => r.severity === 'NOMINAL').length / readings.length) * 1000) / 10;

  return {
    totalSites: sites.length,
    totalDevices: devices.length,
    onlineDevices,
    openAlertsCount: openAlerts.length,
    criticalAlertsCount: criticalCount,
    compliancePct: avgCompliance,
    siteMkts,
  };
}
