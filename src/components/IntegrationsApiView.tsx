import { useMemo, useState } from 'react';
import { CreditCard, Play, Terminal } from 'lucide-react';
import { calculateMonthlyBilling, type IntegrationChannel } from '../shared/coldchain';

interface IntegrationsApiViewProps {
  integrations: IntegrationChannel[];
  onToggleIntegration: (id: string, enabled: boolean) => Promise<void>;
  onTestIntegration: (id: string) => Promise<{ dispatchedAt: string; samplePayload: unknown }>;
}

export function IntegrationsApiView({
  integrations,
  onToggleIntegration,
  onTestIntegration,
}: IntegrationsApiViewProps) {
  const [testOutput, setTestOutput] = useState<{ id: string; payload: string } | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  // Per-Sensor Billing Estimator state
  const [sensorCount, setSensorCount] = useState<number>(25);
  const [cellularNodes, setCellularNodes] = useState<number>(4);
  const [tier, setTier] = useState<'MVP_LEAN' | 'PILOT_PRO' | 'TOP_END'>('PILOT_PRO');

  const billing = useMemo(
    () => calculateMonthlyBilling(sensorCount, tier, cellularNodes),
    [sensorCount, tier, cellularNodes]
  );

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const res = await onTestIntegration(id);
      setTestOutput({ id, payload: JSON.stringify(res.samplePayload, null, 2) });
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
          Notification Channels, ERP Connectors & Monetization
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          TRAI DLT SMS, WhatsApp Business, Exotel Voice, Zoho/Tally/SAP webhooks, and per-sensor subscription billing
        </p>
      </div>

      {/* Integration Channels Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {integrations.map((ch) => (
          <article
            key={ch.id}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {ch.category} · {ch.label}
                </div>
                <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white">
                  {ch.provider}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => onToggleIntegration(ch.id, !ch.enabled)}
                className={`min-h-[34px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  ch.enabled
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {ch.enabled ? 'Enabled' : 'Paused'}
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{ch.notes}</p>

            <div className="mt-3 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              <div className="truncate">Endpoint / Sender: {ch.endpointOrSender}</div>
              <div>Template / Signing: {ch.templateId}</div>
              {ch.category === 'SMS' && (
                <div className="pt-1 text-sky-700 dark:text-sky-400">
                  DLT Body: CRYOGR ALERT: &#123;#var#&#125; at &#123;#var#&#125; is &#123;#var#&#125; (limit &#123;#var#&#125;). Door: &#123;#var#&#125;. Ref: &#123;#var#&#125; - CryoGrid
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Status: <strong className="text-slate-800 dark:text-slate-200">{ch.lastStatus}</strong>
                {ch.lastDispatchedAt ? ` · ${new Date(ch.lastDispatchedAt).toLocaleTimeString()}` : ''}
              </span>
              <button
                type="button"
                disabled={testingId === ch.id}
                onClick={() => handleTest(ch.id)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5" />
                {testingId === ch.id ? 'Sending...' : 'Send Signed Test'}
              </button>
            </div>
          </article>
        ))}
      </div>

      {testOutput && (
        <section className="rounded-xl border border-slate-200 bg-slate-950 p-4 text-slate-100">
          <div className="flex items-center gap-2 text-xs font-medium text-sky-400">
            <Terminal className="h-4 w-4" />
            <span>Dispatched Signed Test Payload ({testOutput.id})</span>
          </div>
          <pre className="mt-2 overflow-x-auto font-mono text-xs text-slate-200">{testOutput.payload}</pre>
        </section>
      )}

      {/* Per-Sensor SaaS Billing Estimator + REST/MQTT Contract */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Razorpay / Stripe Per-Sensor Billing Estimator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Unit economics calculator across MVP, Pilot, and Enterprise tiers
              </p>
            </div>
            <CreditCard className="h-5 w-5 text-slate-500 shrink-0" />
          </div>

          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'MVP_LEAN', label: 'Lean MVP ($12/node)' },
                  { id: 'PILOT_PRO', label: 'Pilot Pro ($22/node)' },
                  { id: 'TOP_END', label: 'Enterprise ($38/node)' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTier(item.id)}
                  className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    tier === item.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">
                  Total Active Sensors ({sensorCount})
                </span>
                <input
                  type="range"
                  min={1}
                  max={250}
                  value={sensorCount}
                  onChange={(e) => setSensorCount(Number(e.target.value))}
                  className="mt-2 w-full"
                />
              </label>
              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">
                  4G Cellular GPS Nodes ({cellularNodes})
                </span>
                <input
                  type="range"
                  min={0}
                  max={sensorCount}
                  value={Math.min(cellularNodes, sensorCount)}
                  onChange={(e) => setCellularNodes(Number(e.target.value))}
                  className="mt-2 w-full"
                />
              </label>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{billing.tierName}</div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                  ${billing.totalMonthlyUsd.toLocaleString()}/mo
                </span>
                <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                  Annual prepay: ${billing.annualDiscountedUsd.toLocaleString()}/yr (-15%)
                </span>
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                {billing.includedFeatures.map((feat) => (
                  <li key={feat}>• {feat}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Live API & MQTT Topic Specification */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            MQTT Topic & REST Ingestion Contract
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Every gateway, firmware binary, and ERP connector adheres to this canonical schema.
          </p>

          <div className="mt-4 space-y-3 font-mono text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">MQTT PUBLISH TOPIC (QoS 1, TLS 8883)</div>
              <div className="mt-1 text-slate-800 dark:text-slate-200">
                cryogrid/&#123;tenant&#125;/&#123;site_slug&#125;/&#123;device_id&#125;/telemetry
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-950 p-3 text-slate-200">
              <div className="text-[11px] font-semibold text-emerald-400">POST /api/v1/ingest · CANONICAL PAYLOAD</div>
              <pre className="mt-1.5 overflow-x-auto text-[11px] leading-relaxed">{`{
  "deviceId": "CG-MUM-01",
  "tempC": 4.62,
  "humidityPct": 48.2,
  "doorOpen": false,
  "batteryMv": 3620,
  "rssiDbm": -74,
  "buffered": false
}`}</pre>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
