export interface StackStage {
  id: 'MVP' | 'PILOT' | 'TOP_END';
  label: string;
  timeline: string;
  summary: string;
  layers: Array<{
    layer: string;
    choice: string;
    rationale: string;
  }>;
  milestones: string[];
}

export interface ArchitectureSection {
  id: string;
  number: string;
  title: string;
  recommendedStack: string;
  summary: string;
  integrationFlow: string[];
  tradeoffs: string;
}

export const DATA_FLOW_NODES = [
  { id: 'sensor', title: '1. Sensor', detail: 'SHT31 / DS18B20 / PT100 + Reed Switch' },
  { id: 'firmware', title: '2. MCU Firmware', detail: 'ESP32 / STM32WL · C++ PlatformIO · SPIFFS Buffer' },
  { id: 'gateway', title: '3. Gateway & Radio', detail: 'Wi-Fi / LoRaWAN (ChirpStack) / 4G Cat-1' },
  { id: 'broker', title: '4. MQTT Broker', detail: 'Mosquitto (MVP) -> EMQX / AWS IoT Core' },
  { id: 'ingest', title: '5. Ingestion & DB', detail: 'Node/FastAPI Worker -> TimescaleDB + Redis' },
  { id: 'rules', title: '6. Rules & Escalation', detail: 'Delay Confirmation -> SMS -> WhatsApp -> Voice' },
  { id: 'surface', title: '7. Surfaces & ERP', detail: 'Next.js Web + Cold-Room PWA + PDF + Zoho/SAP' },
] as const;

export const TECHNICAL_ARCHITECTURE_SECTIONS: ArchitectureSection[] = [
  {
    id: 'frontend',
    number: '01',
    title: 'Frontend & Operator Surface Layer',
    recommendedStack: 'Next.js 15 (App Router) + TypeScript + Tailwind CSS + Recharts / Apache ECharts + TanStack Query + Vercel',
    summary:
      'Provides two distinct operational modes from one codebase: a high-density desktop fleet & compliance dashboard for QA managers, and a glove-friendly Cold-Room PWA with oversized red/green status states and one-tap alert acknowledgement.',
    integrationFlow: [
      'Deployed on Vercel Edge Network (or CloudFront + S3) with automatic preview branches per PR.',
      'Fetches historical rollups and compliance aggregates over HTTPS REST via TanStack Query with stale-while-revalidate caching.',
      'Maintains a persistent WSS (WebSocket) connection to the backend gateway for sub-second live telemetry ticks and excursion state changes.',
      'Service Worker caches active room thresholds and triggers Firebase Cloud Messaging (FCM) push notifications when alarms fire.',
    ],
    tradeoffs:
      'Next.js App Router on Vercel eliminates CDN/SSR ops overhead and enables fast SEO/marketing + portal delivery; Vite SPA works equally well behind an Nginx reverse proxy on a single VPS during MVP.',
  },
  {
    id: 'backend',
    number: '02',
    title: 'Backend API, Ingestion & Rules Engine',
    recommendedStack: 'Node.js (NestJS or Express + TypeScript) for Core API & WebSockets + Python (FastAPI) for PDF & MKT Analytics + BullMQ / Redis',
    summary:
      'Splits workload into three decoupled responsibilities: stateless REST/WebSocket APIs, a high-throughput MQTT ingestion consumer, and an asynchronous rules/escalation worker fleet.',
    integrationFlow: [
      'MQTT Consumer subscribes to cryogrid/{tenant}/{site}/{device_id}/telemetry over mTLS (port 8883) and validates JSON/CBOR schemas via Zod/Pydantic.',
      'Valid readings batch-insert into TimescaleDB and update hot device state in Redis (SETEX) for instant dashboard hydration.',
      'Rules Engine evaluates min/max thresholds against confirmation delay timers (ignoring brief compressor defrost cycles) and correlates reed-switch door events.',
      'Unacknowledged critical excursions enqueue delayed BullMQ jobs: SMS at T+0m -> WhatsApp at T+5m -> Voice Call at T+10m -> QA Lead at T+15m.',
    ],
    tradeoffs:
      'Using Node.js/TypeScript shares exact MKT and threshold validation logic between server and React frontend; adding FastAPI later unlocks WeasyPrint PDF generation and scikit-learn predictive compressor analytics.',
  },
  {
    id: 'database',
    number: '03',
    title: 'Database, Time-Series & Storage Layer',
    recommendedStack: 'PostgreSQL 16 + TimescaleDB Extension + Redis 7 + AWS S3 (or MinIO)',
    summary:
      'Consolidates relational business data (tenants, sites, devices, threshold rules, alert audit trails) and high-frequency sensor time-series into a single ACID-compliant PostgreSQL cluster.',
    integrationFlow: [
      'telemetry_readings runs as a TimescaleDB hypertable partitioned into 1-day chunks with automated columnar compression after 7 days.',
      'Continuous aggregates pre-compute 1-hour and 1-day AVG/MIN/MAX/MKT rollups so 12-month audit queries return in <50ms.',
      'Redis stores live last-seen timestamps, WebSocket pub/sub channels, and BullMQ escalation job queues.',
      'AWS S3 stores signed ICH/GDP PDF compliance reports, encrypted OTA firmware binaries (.bin), and sensor calibration certificates.',
    ],
    tradeoffs:
      'Single PostgreSQL + TimescaleDB beats running MongoDB + InfluxDB side-by-side because relational joins (device calibration -> site thresholds -> readings) remain transactional and easy to back up.',
  },
  {
    id: 'iot-edge',
    number: '04',
    title: 'Hardware, Firmware & Gateway Connectivity',
    recommendedStack: 'ESP32 / STM32WL (C++ PlatformIO / ESP-IDF) + ChirpStack LoRaWAN + Mosquitto / AWS IoT Core',
    summary:
      'Resilient edge nodes engineered for sub-zero condensation, RF-shielded steel cold rooms, and intermittent warehouse Wi-Fi or highway cellular coverage.',
    integrationFlow: [
      'ESP32 (Wi-Fi) or STM32WL (LoRaWAN) samples SHT31/DS18B20/PT100 probes and door reed switch every 60s, then enters deep sleep.',
      'When connectivity drops, readings append to local SPIFFS/LittleFS flash ring-buffer with RTC timestamps and backfill chronologically on reconnect.',
      'LoRaWAN nodes transmit compact payloads through industrial RAK/Milesight gateways with 4G LTE failover to ChirpStack.',
      'Signed OTA firmware updates deploy with dual-partition boot verification and automatic rollback if the node fails to check in within 90 seconds.',
    ],
    tradeoffs:
      'Starting MVP with ESP32 + Wi-Fi cuts BOM under $18 and avoids gateway provisioning; migrating to LoRaWAN + glycol-bottle probes in Pilot solves RF attenuation inside insulated walk-in freezers.',
  },
  {
    id: 'cloud-hosting',
    number: '05',
    title: 'Cloud Infrastructure, DevOps & Security',
    recommendedStack: 'Vercel (Frontend) + AWS ECS Fargate / EC2 Docker Compose + AWS RDS/Timescale + AWS IoT Core + Terraform + Prometheus/Grafana',
    summary:
      'Start on a single Docker Compose VM in Weeks 1–16, then graduate seamlessly to managed AWS services with zero architectural rewrites.',
    integrationFlow: [
      'GitHub Actions runs TypeScript/Python unit tests, builds Docker images, compiles PlatformIO firmware binaries, and pushes to AWS ECR.',
      'TLS 1.3 everywhere: mTLS X.509 certificates on MQTT devices, JWT/Keycloak RBAC on REST/WSS endpoints, and KMS encryption at rest.',
      'Prometheus scrapes ingestion lag, MQTT queue depth, and notification delivery latency; Sentry captures runtime exceptions.',
      'Automated daily pg_dump snapshots to S3 Glacier with weekly automated restore verification drills.',
    ],
    tradeoffs:
      'Hosting the frontend on Vercel gives instant global edge caching and zero-downtime rollbacks, while keeping stateful MQTT brokers and TimescaleDB on AWS (in ap-south-1 / us-east-1) keeps IoT ingestion latency low.',
  },
  {
    id: 'integrations',
    number: '06',
    title: 'External Notifications, Billing & ERP Connectors',
    recommendedStack: 'MSG91/Twilio (DLT SMS) + WhatsApp Business API + Exotel Voice + Stripe/Razorpay + Zoho/Tally/SAP Webhooks',
    summary:
      'Most of a cold-chain product’s value lies in alerts that reliably wake a human at 2 AM and compliance exports that plug straight into customer quality systems.',
    integrationFlow: [
      'SMS templates pre-registered under TRAI DLT (India) or A2P 10DLC (US) dispatch in <5 seconds on confirmed breaches.',
      'Outbound webhook dispatcher signs JSON payloads with HMAC-SHA256 headers and retries with exponential backoff to customer ERPs.',
      'Per-sensor metered subscriptions sync via Stripe/Razorpay webhooks whenever a site activates or decommissions hardware nodes.',
    ],
    tradeoffs:
      'Separating notification adapters behind a unified Escalation Dispatcher interface lets customers choose regional providers (MSG91/Exotel in India, Twilio/SES globally) without modifying alert logic.',
  },
];

export const STARTUP_STAGES: StackStage[] = [
  {
    id: 'MVP',
    label: 'Stage 1: Lean MVP',
    timeline: 'Weeks 1 to 16',
    summary:
      'Prove the vertical slice fast: one sensor reading every 60s into TimescaleDB, threshold alert with confirmation delay, and reliable SMS delivery.',
    layers: [
      { layer: 'Hardware', choice: 'ESP32 + SHT31 / DS18B20 + Reed Switch', rationale: 'Low BOM (<$18), off-the-shelf IP65 enclosure, USB + Li-ion backup.' },
      { layer: 'Firmware', choice: 'C++ with PlatformIO + PubSubClient', rationale: 'Deep sleep scheduling, NTP timestamps, watchdog timer, compact JSON.' },
      { layer: 'Network & Broker', choice: 'Direct Wi-Fi -> Mosquitto MQTT', rationale: 'Zero gateway hardware cost for first 5 cold-room pilot sites.' },
      { layer: 'Backend & DB', choice: 'Node.js / FastAPI + PostgreSQL + TimescaleDB', rationale: 'Single database for both business entities and hypertable time-series.' },
      { layer: 'Frontend & Alerts', choice: 'Next.js / React + MSG91/Twilio SMS', rationale: 'TRAI DLT template registered early; clear red/green alert state.' },
    ],
    milestones: [
      'Initialize monorepo: firmware/, backend/, web/',
      'Flash ESP32 with SHT31 + reed switch publishing to Mosquitto over TLS',
      'Create TimescaleDB hypertable + continuous 1-hour aggregates',
      'Wire threshold confirmation delay (prevents false alarms on defrost cycles)',
      'Register DLT sender/templates & verify live SMS delivery under 10s',
    ],
  },
  {
    id: 'PILOT',
    label: 'Stage 2: Commercial Pilot',
    timeline: 'Weeks 16 to 34',
    summary:
      'Harden for real warehouses and refrigerated trucks: LoRa/GSM nodes, offline SPIFFS buffering, signed OTA, WhatsApp + Voice escalation, and GDP PDF audits.',
    layers: [
      { layer: 'Hardware', choice: 'LoRaWAN (STM32WL) + 4G Cat-1 GPS + Glycol Probes', rationale: 'Penetrates insulated steel cold rooms; glycol simulates product core temp.' },
      { layer: 'Firmware', choice: 'ESP-IDF / Zephyr RTOS + Flash Backfill + Signed OTA', rationale: 'Zero data loss during Wi-Fi/cellular dropouts; safe boot rollback.' },
      { layer: 'Network & Broker', choice: 'Industrial RAK/Milesight LoRa Gateway + ChirpStack', rationale: '4G LTE failover inside cold storage facilities.' },
      { layer: 'Backend & DB', choice: 'BullMQ/Celery Workers + Redis + S3/MinIO', rationale: 'Async PDF generation, cached live state, automated tested backups.' },
      { layer: 'Frontend & Alerts', choice: 'Cold-Room PWA + WhatsApp + Exotel Voice + Sentry', rationale: 'Gloved one-tap ack at 2 AM; Prometheus/Grafana ops visibility.' },
    ],
    milestones: [
      'Implement local ring-buffer flash storage & chronological backfill API',
      'Deploy signed OTA update pipeline with automatic rollback on failed boot',
      'Launch multi-step escalation: SMS (0m) -> WhatsApp (5m) -> Voice Call (10m)',
      'Ship ICH/GDP Mean Kinetic Temperature (MKT) signed PDF compliance reports',
      'Run 14-day environmental chamber & borrowed cold-room soak tests',
    ],
  },
  {
    id: 'TOP_END',
    label: 'Stage 3: Post-Revenue Scale',
    timeline: 'Month 9+',
    summary:
      'Enterprise fleet scale: custom condensation-proof PCBs, clustered EMQX/Kafka ingestion, Keycloak multi-tenancy, ERP connectors, and predictive ML.',
    layers: [
      { layer: 'Hardware', choice: 'Custom KiCad PCB + Li-SOCl2 + IP67 Condensation-Proof', rationale: '5-year battery life at -30°C; BLE phone commissioning for installers.' },
      { layer: 'Firmware', choice: 'Protobuf/CBOR Payloads + Secure Boot + Flash Encryption', rationale: '70% payload size reduction over cellular NB-IoT; hardware root of trust.' },
      { layer: 'Network & Broker', choice: 'Clustered EMQX / AWS IoT Core + Kafka/Redpanda', rationale: 'Handles 100k+ concurrent MQTT sockets with mTLS cert rotation.' },
      { layer: 'Backend & DB', choice: 'Go Ingestion + Timescale Compression + ClickHouse', rationale: 'Sub-second multi-year fleet queries and high-cardinality analytics.' },
      { layer: 'Integrations & AI', choice: 'Keycloak SSO + SAP/Zoho/Tally + Compressor ML', rationale: 'Detect door-seal & compressor degradation from thermal recovery curves.' },
    ],
    milestones: [
      'Transition from JSON to CBOR/Protobuf payloads with schema versioning',
      'Enable Keycloak RBAC, SSO, and strict per-tenant isolation',
      'Ship pre-built ERP/WMS webhooks (Zoho Inventory, TallyPrime, SAP)',
      'Train compressor recovery & door-seal drift anomaly models on clean history',
      'Migrate Docker Compose stack to Terraform-managed Kubernetes clusters',
    ],
  },
];

export const STARTER_CODE_ARTIFACTS = {
  firmware: {
    filename: 'firmware/src/main.cpp',
    title: 'ESP32 Production Firmware (PlatformIO + SHT31 + Offline Flash Buffer + MQTT)',
    language: 'cpp',
    code: `#include <WiFi.h>
#include <PubSubClient.h>
#include <Wire.h>
#include <SPIFFS.h>
#include <esp_task_wdt.h>
#include "Adafruit_SHT31.h"

#define DEVICE_ID     "CG-ROOM-01"
#define MQTT_TOPIC    "cryogrid/pharma-west/mumbai-hub/CG-ROOM-01/telemetry"
#define REED_PIN      14
#define WDT_TIMEOUT_S 30

Adafruit_SHT31 sht31 = Adafruit_SHT31();
WiFiClient espClient;
PubSubClient mqtt(espClient);

void bufferOfflineReading(const char* payload) {
  File f = SPIFFS.open("/backfill.jsonl", FILE_APPEND);
  if (f) {
    f.println(payload);
    f.close();
  }
}

void flushOfflineBuffer() {
  if (!SPIFFS.exists("/backfill.jsonl") || !mqtt.connected()) return;
  File f = SPIFFS.open("/backfill.jsonl", FILE_READ);
  while (f.available()) {
    String line = f.readStringUntil('\\n');
    if (line.length() > 4) mqtt.publish(MQTT_TOPIC, line.c_str(), true);
  }
  f.close();
  SPIFFS.remove("/backfill.jsonl");
}

void setup() {
  Serial.begin(115200);
  esp_task_wdt_init(WDT_TIMEOUT_S, true);
  esp_task_wdt_add(NULL);
  pinMode(REED_PIN, INPUT_PULLUP);
  SPIFFS.begin(true);
  sht31.begin(0x44);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  mqtt.setServer(MQTT_BROKER_HOST, 8883);
}

void loop() {
  esp_task_wdt_reset();
  float tempC = sht31.readTemperature();
  float humPct = sht31.readHumidity();
  bool doorOpen = digitalRead(REED_PIN) == HIGH;
  int batteryMv = analogReadMilliVolts(34) * 2;

  char payload[256];
  snprintf(payload, sizeof(payload),
    "{\\"device_id\\":\\"%s\\",\\"ts\\":%lu,\\"temp_c\\":%.2f,\\"humidity_pct\\":%.1f,\\"door_open\\":%s,\\"battery_mv\\":%d,\\"rssi_dbm\\":%d}",
    DEVICE_ID, (unsigned long)time(nullptr), tempC, humPct,
    doorOpen ? "true" : "false", batteryMv, WiFi.RSSI());

  if (WiFi.status() == WL_CONNECTED && mqtt.connect(DEVICE_ID)) {
    flushOfflineBuffer();
    mqtt.publish(MQTT_TOPIC, payload, true);
  } else {
    bufferOfflineReading(payload);
  }
  esp_deep_sleep(60ULL * 1000000ULL);
}`,
  },
  database: {
    filename: 'backend/db/timescaledb_schema.sql',
    title: 'PostgreSQL + TimescaleDB Schema (Hypertables, Continuous Aggregates & Retention)',
    language: 'sql',
    code: `CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE sites (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  asset_type TEXT NOT NULL,
  min_temp_c DOUBLE PRECISION NOT NULL,
  max_temp_c DOUBLE PRECISION NOT NULL,
  confirm_delay_min INTEGER NOT NULL DEFAULT 5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites(id),
  hardware_profile TEXT NOT NULL,
  mqtt_topic TEXT UNIQUE NOT NULL,
  fw_version TEXT NOT NULL,
  api_key_hash TEXT NOT NULL,
  calibration_due_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE telemetry_readings (
  ts TIMESTAMPTZ NOT NULL,
  device_id TEXT NOT NULL REFERENCES devices(id),
  site_id TEXT NOT NULL REFERENCES sites(id),
  temp_c DOUBLE PRECISION NOT NULL,
  humidity_pct DOUBLE PRECISION,
  door_open BOOLEAN NOT NULL DEFAULT FALSE,
  battery_mv INTEGER NOT NULL,
  rssi_dbm INTEGER NOT NULL,
  buffered BOOLEAN NOT NULL DEFAULT FALSE
);

SELECT create_hypertable('telemetry_readings', 'ts', chunk_time_interval => INTERVAL '1 day');
CREATE INDEX idx_readings_device_ts ON telemetry_readings (device_id, ts DESC);

CREATE MATERIALIZED VIEW telemetry_hourly
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('1 hour', ts) AS bucket,
  device_id,
  AVG(temp_c) AS avg_temp_c,
  MIN(temp_c) AS min_temp_c,
  MAX(temp_c) AS max_temp_c,
  COUNT(*) FILTER (WHERE door_open) AS door_open_ticks
FROM telemetry_readings
GROUP BY bucket, device_id;

SELECT add_retention_policy('telemetry_readings', INTERVAL '365 days');`,
  },
  docker: {
    filename: 'docker-compose.yml',
    title: 'Single-VM MVP Deployment (Mosquitto + TimescaleDB + Redis + CryoGrid API)',
    language: 'yaml',
    code: `services:
  timescaledb:
    image: timescale/timescaledb:latest-pg16
    environment:
      POSTGRES_DB: cryogrid
      POSTGRES_USER: cryogrid
      POSTGRES_PASSWORD: \${DB_PASSWORD}
    volumes:
      - tsdata:/var/lib/postgresql/data
    ports: ["5432:5432"]

  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]

  mosquitto:
    image: eclipse-mosquitto:2
    ports: ["1883:1883", "8883:8883"]
    volumes:
      - ./mosquitto/mosquitto.conf:/mosquitto/config/mosquitto.conf
      - ./mosquitto/certs:/mosquitto/certs

  backend:
    build: ./backend
    depends_on: [timescaledb, redis, mosquitto]
    environment:
      DATABASE_URL: postgres://cryogrid:\${DB_PASSWORD}@timescaledb:5432/cryogrid
      MQTT_BROKER_URL: mqtts://mosquitto:8883
      REDIS_URL: redis://redis:6379
    ports: ["3000:3000"]

volumes:
  tsdata:`,
  },
  mosquitto: {
    filename: 'mosquitto/mosquitto.conf',
    title: 'Mosquitto MQTT Broker Configuration (TLS + ACL + Persistence)',
    language: 'ini',
    code: `persistence true
persistence_location /mosquitto/data/
log_dest stdout

listener 8883
cafile /mosquitto/certs/ca.crt
certfile /mosquitto/certs/server.crt
keyfile /mosquitto/certs/server.key
require_certificate false

allow_anonymous false
password_file /mosquitto/config/passwd
acl_file /mosquitto/config/acl`,
  },
} as const;

export function generateArchitectureMarkdown(): string {
  const sectionsText = TECHNICAL_ARCHITECTURE_SECTIONS.map(
    (s) =>
      `## ${s.number}. ${s.title}\n\n**Recommended Tech Stack:** ${s.recommendedStack}\n\n${s.summary}\n\n**How It Integrates:**\n${s.integrationFlow.map((item) => `- ${item}`).join('\n')}\n\n**Architectural Trade-off:** ${s.tradeoffs}\n`
  ).join('\n');

  return `# CryoGrid — Cold-Chain Monitoring Startup Technical Architecture

## End-to-End Data Flow
\`Sensor (SHT31/DS18B20/PT100 + Reed) -> MCU Firmware (ESP32/STM32WL) -> Wi-Fi / LoRaWAN / 4G -> MQTT Broker (Mosquitto / AWS IoT Core) -> Ingestion Workers -> TimescaleDB + Redis -> Rules & Escalation Engine (SMS / WhatsApp / Voice) -> Next.js Web & Cold-Room PWA + Signed PDF + ERP Webhooks\`

${sectionsText}
## Phased Execution Roadmap
${STARTUP_STAGES.map((st) => `### ${st.label} (${st.timeline})\n${st.summary}\n${st.milestones.map((m) => `- [ ] ${m}`).join('\n')}`).join('\n\n')}
`;
}
