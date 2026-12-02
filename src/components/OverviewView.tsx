import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, DoorOpen, AlertTriangle, Thermometer, Wifi } from 'lucide-react';
import type { OverviewMetrics } from '../api/client';
import { calculateMKT, summarizeExcursions, type AlertRecord, type Device, type Site, type TelemetryReading } from '../shared/coldchain';

const SENSOR_SERIES_COLORS = ['#0284c7', '#f59e0b', '#8b5cf6', '#0d9488'];

interface OverviewViewProps {
  overview: OverviewMetrics;
  sites: Site[];
  devices: Device[];
  readings: TelemetryReading[];
  alerts: AlertRecord[];
  coldRoomMode: boolean;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
  onSelectSiteForReport: (siteId: string) => void;
  onNavigate: (tab: 'overview' | 'alerts' | 'fleet' | 'devices' | 'reports' | 'integrations' | 'blueprint') => void;
}

export function OverviewView({
  overview,
  sites,
  devices,
  readings,
  alerts,
  coldRoomMode,
  onAcknowledgeAlert,
  onSelectSiteForReport,
  onNavigate,
}: OverviewViewProps) {
  const [selectedSiteId, setSelectedSiteId] = useState<string>(sites[0]?.id ?? '');
  const [ackLoadingId, setAckLoadingId] = useState<string | null>(null);

  const activeSite = useMemo(
    () => sites.find((s) => s.id === selectedSiteId) ?? sites[0],
    [sites, selectedSiteId]
  );

  const siteDevices = useMemo(
    () => devices.filter((d) => d.siteId === activeSite?.id),
    [devices, activeSite]
  );

  const siteReadings = useMemo(() => {
    if (!activeSite) return [];
    return readings.filter((r) => r.siteId === activeSite.id);
  }, [readings, activeSite]);

  // Bucket readings by rounded minute label so each sensor plots as its own clean continuous line
  const chartData = useMemo(() => {
    const buckets = new Map<string, Record<string, string | number | boolean>>();
    const sorted = [...siteReadings].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts)).slice(-96);
    for (const r of sorted) {
      const d = new Date(r.ts);
      const key = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
      const label = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const row = buckets.get(key) ?? { time: label };
      row[r.deviceId] = r.tempC;
      buckets.set(key, row);
    }
    return Array.from(buckets.values()).slice(-36);
  }, [siteReadings]);

  const siteMkt = useMemo(
    () => calculateMKT(siteReadings.map((r) => r.tempC)),
    [siteReadings]
  );

  const siteSummary = useMemo(() => {
    if (!activeSite) return null;
    return summarizeExcursions(siteReadings, activeSite.minTempC, activeSite.maxTempC, 10);
  }, [siteReadings, activeSite]);

  const openAlerts = useMemo(
    () => alerts.filter((a) => a.status === 'OPEN'),
    [alerts]
  );

  const handleAck = async (id: string) => {
    setAckLoadingId(id);
    try {
      await onAcknowledgeAlert(id);
    } finally {
      setAckLoadingId(null);
    }
  };

  const yDomain = useMemo(() => {
    if (!activeSite) return [0, 15] as [number, number];
    const temps = siteReadings.map((r) => r.tempC);
    const minVal = Math.min(activeSite.minTempC, ...(temps.length ? temps : [activeSite.minTempC]));
    const maxVal = Math.max(activeSite.maxTempC, ...(temps.length ? temps : [activeSite.maxTempC]));
    return [Math.floor(minVal - 2), Math.ceil(maxVal + 2)] as [number, number];
  }, [activeSite, siteReadings]);

  return (
    <div className="space-y-6">
      {/* Priority Gloved-Operator Cold-Room Excursion Strip when alerts are OPEN */}
      {openAlerts.length > 0 && (
        <section
          aria-label="Active Cold-Chain Excursions"
          className="rounded-xl border border-red-300 bg-red-50/90 p-4 dark:border-red-900/70 dark:bg-red-950/50"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{openAlerts.length} Active Excursion{openAlerts.length > 1 ? 's' : ''} Awaiting Operator Ack</span>
              </div>
              <p className={`font-medium text-slate-900 dark:text-slate-100 ${coldRoomMode ? 'text-lg' : 'text-sm'}`}>
                {openAlerts[0].siteName} · {openAlerts[0].message}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Escalation Step {openAlerts[0].escalationStep} ({openAlerts[0].lastEscalatedChannel})</span>
                <span aria-hidden="true">·</span>
                <span>{openAlerts[0].doorCorrelated ? 'Door Reed Switch Open' : 'Doors Closed (Equipment Fault)'}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={ackLoadingId === openAlerts[0].id}
                onClick={() => handleAck(openAlerts[0].id)}
                className={`inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-60 whitespace-nowrap shrink-0 ${
                  coldRoomMode ? 'min-h-[54px] px-7 text-base' : 'min-h-[42px] px-5 text-sm'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                {ackLoadingId === openAlerts[0].id ? 'Acknowledging...' : `One-Tap Ack (${openAlerts[0].id})`}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('alerts')}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                View Escalation Chain
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Monitored Cold Assets</div>
          <div className={`mt-2 font-semibold text-slate-900 dark:text-white tabular-nums ${coldRoomMode ? 'text-4xl' : 'text-3xl'}`}>
            {overview.onlineDevices} / {overview.totalDevices}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Across {overview.totalSites} warehouses & reefer trucks
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Open Excursions</div>
          <div
            className={`mt-2 font-semibold tabular-nums ${coldRoomMode ? 'text-4xl' : 'text-3xl'} ${
              overview.openAlertsCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {overview.openAlertsCount}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {overview.criticalAlertsCount} critical · {overview.openAlertsCount === 0 ? 'All envelopes nominal' : 'Escalation active'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Fleet In-Spec Compliance</div>
          <div className={`mt-2 font-semibold text-slate-900 dark:text-white tabular-nums ${coldRoomMode ? 'text-4xl' : 'text-3xl'}`}>
            {overview.compliancePct.toFixed(1)}%
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Calculated over live & backfilled readings
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Selected Site MKT (Arrhenius)</div>
          <div className={`mt-2 font-semibold font-mono text-slate-900 dark:text-white tabular-nums ${coldRoomMode ? 'text-4xl' : 'text-3xl'}`}>
            {siteMkt !== null ? `${siteMkt.toFixed(2)}°C` : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            ICH/USP kinetic thermal exposure
          </div>
        </div>
      </section>

      {/* Main Telemetry Chart + Site Selector */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-slate-800 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {activeSite?.name ?? 'Cold-Chain Telemetry'}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{activeSite?.location}</span>
              <span aria-hidden="true">·</span>
              <span>{activeSite?.productProfile}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Target {activeSite?.minTempC}°C to {activeSite?.maxTempC}°C
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="overview-site-select" className="sr-only">
              Select cold-chain site
            </label>
            <select
              id="overview-site-select"
              value={activeSite?.id ?? ''}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                if (activeSite) onSelectSiteForReport(activeSite.id);
                onNavigate('reports');
              }}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              Open Compliance PDF
            </button>
          </div>
        </div>

        <div className="mt-5 h-[310px] w-full" data-testid="telemetry-chart-container">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              No telemetry readings recorded for this site yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis
                  dataKey="time"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={yDomain}
                  tickFormatter={(v) => `${v}°`}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: unknown) => {
                    const num = typeof value === 'number' ? value.toFixed(2) : String(value);
                    return [`${num} °C`, String(name)];
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                {activeSite && (
                  <ReferenceArea
                    y1={activeSite.minTempC}
                    y2={activeSite.maxTempC}
                    fill="#16a34a"
                    fillOpacity={0.08}
                  />
                )}
                {activeSite && (
                  <ReferenceLine
                    y={activeSite.maxTempC}
                    stroke="#dc2626"
                    strokeDasharray="4 4"
                    label={{ value: `Max ${activeSite.maxTempC}°C`, fill: '#dc2626', fontSize: 11, position: 'insideTopRight' }}
                  />
                )}
                {activeSite && (
                  <ReferenceLine
                    y={activeSite.minTempC}
                    stroke="#0284c7"
                    strokeDasharray="4 4"
                    label={{ value: `Min ${activeSite.minTempC}°C`, fill: '#0284c7', fontSize: 11, position: 'insideBottomRight' }}
                  />
                )}
                {siteDevices.map((dev, idx) => (
                  <Line
                    key={dev.id}
                    type="monotone"
                    dataKey={dev.id}
                    name={`${dev.id} (${dev.name})`}
                    stroke={SENSOR_SERIES_COLORS[idx % SENSOR_SERIES_COLORS.length]}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Chart Footer Summary */}
        {siteSummary && (
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-xs dark:border-slate-800 sm:grid-cols-4">
            <div>
              <span className="text-slate-500 dark:text-slate-400">6h Excursion Time</span>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {siteSummary.excursionMinutes} min
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Peak / Min Observed</span>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {siteSummary.peakTempC ?? '—'}°C / {siteSummary.minTempC ?? '—'}°C
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Door-Correlated Breaches</span>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {siteSummary.doorCorrelatedCount} events
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Equipment-Driven Breaches</span>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {siteSummary.equipmentDrivenCount} events
              </div>
            </div>
          </div>
        )}
      </section>

      {/* All Sites & Live Nodes Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Live Sensor Nodes ({devices.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {siteDevices.length} node{siteDevices.length === 1 ? '' : 's'} attached to {activeSite?.name}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('devices')}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            Open Telemetry Simulator
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Node & Asset</th>
                <th className="px-4 py-3">Hardware / Radio</th>
                <th className="px-4 py-3 text-right">Live Temp</th>
                <th className="px-4 py-3 text-right">Humidity</th>
                <th className="px-4 py-3">Door State</th>
                <th className="px-4 py-3 text-right">Battery / RSSI</th>
                <th className="px-5 py-3">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {devices.map((d) => {
                const site = sites.find((s) => s.id === d.siteId);
                const stateLabel =
                  d.status === 'CRITICAL'
                    ? 'Critical Breach'
                    : d.status === 'WARNING'
                      ? 'Warning'
                      : d.status === 'OFFLINE'
                        ? 'Offline'
                        : 'Nominal';
                const stateColor =
                  d.status === 'CRITICAL'
                    ? 'text-red-600 dark:text-red-400'
                    : d.status === 'WARNING'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400';

                return (
                  <tr
                    key={d.id}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-white">{d.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{d.id}</span> · {site?.name ?? d.siteId}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                      <div>{d.hardwareProfile}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <Wifi className="h-3 w-3" />
                        <span>{d.connectivity}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{d.fwVersion}</span>
                      </div>
                    </td>
                    <td className={`px-4 py-3.5 text-right font-mono font-semibold tabular-nums ${coldRoomMode ? 'text-lg' : 'text-sm'} ${stateColor}`}>
                      <span className="inline-flex items-center justify-end gap-1">
                        <Thermometer className="h-3.5 w-3.5 opacity-70" />
                        {d.lastTempC.toFixed(1)}°C
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                      {d.lastHumidityPct !== null ? `${d.lastHumidityPct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      {d.doorOpen ? (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                          <DoorOpen className="h-3.5 w-3.5" />
                          Door Open
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Closed</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      <div>{d.batteryMv} mV</div>
                      <div className="text-slate-400">{d.rssiDbm} dBm</div>
                    </td>
                    <td className={`px-5 py-3.5 text-xs font-semibold ${stateColor}`}>
                      {stateLabel}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
