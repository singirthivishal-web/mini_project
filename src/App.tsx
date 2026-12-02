import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  BookOpen,
  Cpu,
  FileBarChart2,
  Map as MapIcon,
  Menu,
  Moon,
  Sun,
  Webhook,
  X,
} from 'lucide-react';
import { api, type BlueprintPayload, type BootstrapPayload } from './api/client';
import { AlertsView } from './components/AlertsView';
import { BlueprintArchitectureView } from './components/BlueprintArchitectureView';
import { DevicesSimulatorView } from './components/DevicesSimulatorView';
import { FleetMapView } from './components/FleetMapView';
import { IntegrationsApiView } from './components/IntegrationsApiView';
import { OverviewView } from './components/OverviewView';
import { ReportsAuditView } from './components/ReportsAuditView';
import type { AlertRule, Device } from './shared/coldchain';

type TabId = 'overview' | 'alerts' | 'fleet' | 'devices' | 'reports' | 'integrations' | 'blueprint';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Live Fleet & Rooms', icon: Activity },
  { id: 'alerts', label: 'Alerts & Escalation', icon: BellRing },
  { id: 'fleet', label: 'Vehicle Fleet Map', icon: MapIcon },
  { id: 'devices', label: 'Devices & Simulator', icon: Cpu },
  { id: 'reports', label: 'Reports & Audit', icon: FileBarChart2 },
  { id: 'integrations', label: 'Integrations & Billing', icon: Webhook },
  { id: 'blueprint', label: 'Startup Architecture', icon: BookOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [blueprint, setBlueprint] = useState<BlueprintPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [coldRoomMode, setColdRoomMode] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [reportSiteId, setReportSiteId] = useState<string | undefined>(undefined);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [simulatingExcursion, setSimulatingExcursion] = useState<boolean>(false);

  const loadAll = useCallback(async () => {
    try {
      const [boot, bp] = await Promise.all([api.getBootstrap(), api.getBlueprint()]);
      setData(boot);
      setBlueprint(bp);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach CryoGrid server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', coldRoomMode);
  }, [coldRoomMode]);

  // Live WebSocket telemetry & alert stream
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = () => {
      // Refresh authoritative state on incoming telemetry or alert events
      api
        .getBootstrap()
        .then((boot) => setData(boot))
        .catch(() => {});
    };

    return () => {
      ws.close();
    };
  }, []);

  const handleAckAlert = async (alertId: string) => {
    await api.ackAlert(alertId, coldRoomMode ? 'Night-Shift Cold-Room Operator' : 'Facility QA Supervisor');
    await loadAll();
  };

  const handleResolveAlert = async (alertId: string) => {
    await api.resolveAlert(alertId);
    await loadAll();
  };

  const handleEscalateAlert = async (alertId: string) => {
    await api.escalateAlert(alertId);
    await loadAll();
  };

  const handleUpdateRule = async (ruleId: string, patch: Partial<AlertRule>) => {
    await api.updateRule(ruleId, patch);
    await loadAll();
  };

  const handleProvisionDevice = async (payload: {
    id: string;
    siteId: string;
    name: string;
    hardwareProfile: Device['hardwareProfile'];
    connectivity: Device['connectivity'];
  }) => {
    const res = await api.provisionDevice(payload);
    await loadAll();
    return res;
  };

  const handleIngestTelemetry = async (payload: {
    deviceId: string;
    tempC: number;
    humidityPct: number;
    doorOpen: boolean;
    batteryMv: number;
    rssiDbm: number;
  }) => {
    await api.ingestTelemetry(payload);
    await loadAll();
  };

  const handleIngestBackfill = async (deviceId: string) => {
    const device = data?.devices.find((d) => d.id === deviceId);
    const base = device?.lastTempC ?? 4.5;
    const now = Date.now();
    const readings = [5, 4, 3, 2, 1, 0].map((idx) => ({
      ts: new Date(now - (idx + 1) * 5 * 60_000).toISOString(),
      tempC: Math.round((base + (idx % 2 === 0 ? 0.4 : -0.3)) * 100) / 100,
      humidityPct: 51,
      doorOpen: false,
      batteryMv: device?.batteryMv ?? 3800,
      rssiDbm: -88,
    }));
    const res = await api.ingestBatchBackfill(deviceId, readings);
    await loadAll();
    return res.count;
  };

  const handleTriggerOta = async (deviceId: string, version: string, simulateRollback: boolean) => {
    await api.triggerOta(deviceId, version, simulateRollback);
    await loadAll();
  };

  const handleToggleIntegration = async (id: string, enabled: boolean) => {
    await api.updateIntegration(id, { enabled });
    await loadAll();
  };

  const handleTestIntegration = async (id: string) => {
    const res = await api.testIntegration(id);
    await loadAll();
    return { dispatchedAt: res.dispatchedAt, samplePayload: res.samplePayload };
  };

  const handleQuickSimulateExcursion = async () => {
    if (!data?.devices[0]) return;
    setSimulatingExcursion(true);
    try {
      const target = data.devices[0];
      await api.ingestTelemetry({
        deviceId: target.id,
        tempC: 11.4,
        humidityPct: 62,
        doorOpen: true,
        batteryMv: target.batteryMv,
        rssiDbm: target.rssiDbm,
      });
      await loadAll();
      setActiveTab('alerts');
    } finally {
      setSimulatingExcursion(false);
    }
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const openAlertsCount = data?.overview.openAlertsCount ?? 0;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-5 dark:border-slate-800">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            CryoGrid
          </span>
        </div>

        <nav aria-label="Primary Sidebar Navigation" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'alerts' && openAlertsCount > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-red-500">
                    {openAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setColdRoomMode((m) => !m)}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <span className="flex items-center gap-2">
              {coldRoomMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-500" />}
              <span>Cold-Room Night Mode</span>
            </span>
            <span className="font-mono text-[11px]">{coldRoomMode ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 flex w-72 flex-col bg-white p-4 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <span className="font-display text-lg font-bold">CryoGrid</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-3 flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium ${
                      activeTab === item.id
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={() => setColdRoomMode((m) => !m)}
              className="mt-4 flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-3 text-xs font-medium dark:border-slate-700"
            >
              <span>Cold-Room Night Mode</span>
              <span className="font-mono">{coldRoomMode ? 'ON' : 'OFF'}</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Strict 3-Zone Top Header */}
        <header className="flex h-16 items-center justify-between gap-8 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-semibold text-slate-900 dark:text-white">
              <span className="hidden sm:inline text-slate-400 font-normal">Operations / </span>
              {activeNav.label}
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-5 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              {wsConnected ? 'WebSocket Stream Live' : 'Reconnecting Stream'}
            </span>
            <button
              type="button"
              onClick={() => setColdRoomMode((m) => !m)}
              className="text-xs font-medium text-slate-700 hover:underline dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              {coldRoomMode ? 'Standard Light View' : 'Cold-Room Night Mode'}
            </button>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              disabled={simulatingExcursion || !data}
              onClick={handleQuickSimulateExcursion}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {simulatingExcursion ? 'Injecting...' : 'Simulate Excursion'}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 p-4 sm:p-6">
          {error && (
            <div className="mb-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          )}

          {loading || !data ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
                ))}
              </div>
              <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  overview={data.overview}
                  sites={data.sites}
                  devices={data.devices}
                  readings={data.readings}
                  alerts={data.alerts}
                  coldRoomMode={coldRoomMode}
                  onAcknowledgeAlert={handleAckAlert}
                  onSelectSiteForReport={(siteId) => setReportSiteId(siteId)}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'alerts' && (
                <AlertsView
                  alerts={data.alerts}
                  rules={data.rules}
                  sites={data.sites}
                  coldRoomMode={coldRoomMode}
                  onAcknowledgeAlert={handleAckAlert}
                  onResolveAlert={handleResolveAlert}
                  onEscalateAlert={handleEscalateAlert}
                  onUpdateRule={handleUpdateRule}
                />
              )}

              {activeTab === 'fleet' && (
                <FleetMapView
                  sites={data.sites}
                  devices={data.devices}
                  readings={data.readings}
                />
              )}

              {activeTab === 'devices' && (
                <DevicesSimulatorView
                  sites={data.sites}
                  devices={data.devices}
                  onProvisionDevice={handleProvisionDevice}
                  onIngestTelemetry={handleIngestTelemetry}
                  onIngestBackfill={handleIngestBackfill}
                  onTriggerOta={handleTriggerOta}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsAuditView
                  sites={data.sites}
                  initialSiteId={reportSiteId}
                  auditLogs={data.auditLogs}
                />
              )}

              {activeTab === 'integrations' && (
                <IntegrationsApiView
                  integrations={data.integrations}
                  onToggleIntegration={handleToggleIntegration}
                  onTestIntegration={handleTestIntegration}
                />
              )}

              {activeTab === 'blueprint' && (
                <BlueprintArchitectureView blueprint={blueprint} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
