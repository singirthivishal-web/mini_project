import { useState } from 'react';
import { ArrowUpRight, CheckCircle2, PhoneCall, ShieldCheck } from 'lucide-react';
import { getEscalationPlan, type AlertRecord, type AlertRule, type Site } from '../shared/coldchain';

interface AlertsViewProps {
  alerts: AlertRecord[];
  rules: AlertRule[];
  sites: Site[];
  coldRoomMode: boolean;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
  onResolveAlert: (alertId: string) => Promise<void>;
  onEscalateAlert: (alertId: string) => Promise<void>;
  onUpdateRule: (ruleId: string, patch: Partial<AlertRule>) => Promise<void>;
}

export function AlertsView({
  alerts,
  rules,
  sites,
  coldRoomMode,
  onAcknowledgeAlert,
  onResolveAlert,
  onEscalateAlert,
  onUpdateRule,
}: AlertsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleDraft, setRuleDraft] = useState<Partial<AlertRule>>({});
  const [ruleError, setRuleError] = useState<string | null>(null);

  const filteredAlerts = alerts.filter((a) => (statusFilter === 'ALL' ? true : a.status === statusFilter));

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  const startEditRule = (rule: AlertRule) => {
    setEditingRuleId(rule.id);
    setRuleDraft({
      minTempC: rule.minTempC,
      maxTempC: rule.maxTempC,
      confirmDelayMin: rule.confirmDelayMin,
      criticalDeltaC: rule.criticalDeltaC,
      doorOpenMaxMin: rule.doorOpenMaxMin,
      lowBatteryMv: rule.lowBatteryMv,
    });
    setRuleError(null);
  };

  const saveRule = async (ruleId: string) => {
    setRuleError(null);
    try {
      await onUpdateRule(ruleId, ruleDraft);
      setEditingRuleId(null);
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : 'Failed to save rule');
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Excursion Triage & Escalation Chain
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            SMS (0m) → WhatsApp (5m) → Voice Call (10m) → QA Manager (15m) until acknowledged
          </p>
        </div>
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
          {(['ALL', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab === 'ALL' ? `All (${alerts.length})` : tab}
            </button>
          ))}
        </div>
      </div>

      {/* Alert Cards */}
      <div className="space-y-4">
        {filteredAlerts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
            <ShieldCheck className="mx-auto h-8 w-8 text-emerald-600" />
            <div className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
              No {statusFilter === 'ALL' ? '' : statusFilter.toLowerCase()} alerts
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              All cold-chain nodes are operating within configured confirmation thresholds.
            </p>
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const chain = getEscalationPlan(alert.escalationStep, alert.status);
            const isCritical = alert.severity === 'CRITICAL';
            const isOpen = alert.status === 'OPEN';

            return (
              <article
                key={alert.id}
                className={`rounded-xl border p-5 transition-colors ${
                  isOpen && isCritical
                    ? 'border-red-300 bg-red-50/50 dark:border-red-900/70 dark:bg-red-950/30'
                    : isOpen
                      ? 'border-amber-300 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          isCritical
                            ? 'text-red-700 dark:text-red-400'
                            : alert.severity === 'WARNING'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {alert.severity} · {alert.status}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">{alert.id}</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {new Date(alert.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <h3 className={`font-semibold text-slate-900 dark:text-white ${coldRoomMode ? 'text-xl' : 'text-base'}`}>
                      {alert.siteName} — {alert.deviceName}
                    </h3>
                    <p className={`text-slate-700 dark:text-slate-300 ${coldRoomMode ? 'text-base' : 'text-sm'}`}>
                      {alert.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      {alert.triggerTempC !== null && (
                        <span className="font-mono tabular-nums">
                          Measured: {alert.triggerTempC.toFixed(1)}°C (Limit: {alert.thresholdC}°C)
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{alert.doorCorrelated ? 'Door-Open Correlated' : 'Closed-Door / Equipment'}</span>
                      {alert.acknowledgedBy && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Ack by {alert.acknowledgedBy}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Operator Actions (oversized in Cold-Room Mode) */}
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {isOpen && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === alert.id}
                          onClick={() => runAction(alert.id, () => onAcknowledgeAlert(alert.id))}
                          className={`inline-flex items-center gap-2 rounded-lg bg-emerald-600 font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap shrink-0 ${
                            coldRoomMode ? 'min-h-[54px] px-7 text-base' : 'min-h-[42px] px-4 text-sm'
                          }`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          One-Tap Acknowledge
                        </button>
                        <button
                          type="button"
                          disabled={busyId === alert.id || alert.escalationStep >= 4}
                          onClick={() => runAction(alert.id, () => onEscalateAlert(alert.id))}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
                        >
                          <PhoneCall className="h-3.5 w-3.5" />
                          Trigger Next Escalation
                        </button>
                      </>
                    )}
                    {alert.status !== 'RESOLVED' && (
                      <button
                        type="button"
                        disabled={busyId === alert.id}
                        onClick={() => runAction(alert.id, () => onResolveAlert(alert.id))}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                </div>

                {/* 4-Step Escalation Timeline */}
                <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800 sm:grid-cols-4">
                  {chain.map((step) => (
                    <div
                      key={step.step}
                      className={`rounded-lg border px-3 py-2 text-xs ${
                        step.status === 'ACTIVE'
                          ? 'border-red-300 bg-white text-red-700 dark:border-red-800 dark:bg-slate-950 dark:text-red-300'
                          : step.status === 'SENT'
                            ? 'border-emerald-200 bg-white text-emerald-700 dark:border-emerald-900 dark:bg-slate-950 dark:text-emerald-400'
                            : 'border-slate-200 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400'
                      }`}
                    >
                      <div className="flex items-center justify-between font-medium">
                        <span>Step {step.step}: {step.channel.replace('_', ' ')}</span>
                        <span className="font-mono">T+{step.delayMinutes}m</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[11px] opacity-85">
                        <span>{step.providerHint}</span>
                        <span className="font-semibold">{step.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Rules & Delay Confirmation Configuration */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Site Threshold Rules & Confirmation Delay Engine
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Delay timers filter out transient compressor defrost cycles while catching real door-open and equipment excursions.
          </p>
        </div>

        {ruleError && (
          <div className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {ruleError}
          </div>
        )}

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {rules.map((rule) => {
            const site = sites.find((s) => s.id === rule.siteId);
            const isEditing = editingRuleId === rule.id;

            return (
              <div key={rule.id} className="p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">{rule.name}</div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {site?.productProfile} · Low battery alert below{' '}
                      <span className="font-mono tabular-nums">{rule.lowBatteryMv} mV</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateRule(rule.id, { enabled: !rule.enabled })}
                      className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        rule.enabled
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {rule.enabled ? 'Rule Active' : 'Rule Paused'}
                    </button>
                    {!isEditing ? (
                      <button
                        type="button"
                        onClick={() => startEditRule(rule)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
                      >
                        Edit Thresholds
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => saveRule(rule.id)}
                          className="min-h-[36px] rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0"
                        >
                          Save Rule
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRuleId(null)}
                          className="min-h-[36px] rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    <label className="text-xs">
                      <span className="block text-slate-500 dark:text-slate-400">Min Temp (°C)</span>
                      <input
                        type="number"
                        step="0.5"
                        value={ruleDraft.minTempC ?? rule.minTempC}
                        onChange={(e) => setRuleDraft((d) => ({ ...d, minTempC: Number(e.target.value) }))}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="text-xs">
                      <span className="block text-slate-500 dark:text-slate-400">Max Temp (°C)</span>
                      <input
                        type="number"
                        step="0.5"
                        value={ruleDraft.maxTempC ?? rule.maxTempC}
                        onChange={(e) => setRuleDraft((d) => ({ ...d, maxTempC: Number(e.target.value) }))}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="text-xs">
                      <span className="block text-slate-500 dark:text-slate-400">Confirm Delay (m)</span>
                      <input
                        type="number"
                        value={ruleDraft.confirmDelayMin ?? rule.confirmDelayMin}
                        onChange={(e) => setRuleDraft((d) => ({ ...d, confirmDelayMin: Number(e.target.value) }))}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="text-xs">
                      <span className="block text-slate-500 dark:text-slate-400">Critical Delta (°C)</span>
                      <input
                        type="number"
                        step="0.5"
                        value={ruleDraft.criticalDeltaC ?? rule.criticalDeltaC}
                        onChange={(e) => setRuleDraft((d) => ({ ...d, criticalDeltaC: Number(e.target.value) }))}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="text-xs">
                      <span className="block text-slate-500 dark:text-slate-400">Door Open Max (m)</span>
                      <input
                        type="number"
                        value={ruleDraft.doorOpenMaxMin ?? rule.doorOpenMaxMin}
                        onChange={(e) => setRuleDraft((d) => ({ ...d, doorOpenMaxMin: Number(e.target.value) }))}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="text-xs">
                      <span className="block text-slate-500 dark:text-slate-400">Low Battery (mV)</span>
                      <input
                        type="number"
                        step="50"
                        value={ruleDraft.lowBatteryMv ?? rule.lowBatteryMv}
                        onChange={(e) => setRuleDraft((d) => ({ ...d, lowBatteryMv: Number(e.target.value) }))}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-6 text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      Envelope: <strong className="font-mono tabular-nums">{rule.minTempC}°C to {rule.maxTempC}°C</strong>
                    </span>
                    <span>
                      Confirmation Delay: <strong className="font-mono tabular-nums">{rule.confirmDelayMin} min</strong>
                    </span>
                    <span>
                      Critical Delta: <strong className="font-mono tabular-nums">±{rule.criticalDeltaC}°C</strong>
                    </span>
                    <span>
                      Door Open Cap: <strong className="font-mono tabular-nums">{rule.doorOpenMaxMin} min</strong>
                    </span>
                    <span>
                      No-Data Timeout: <strong className="font-mono tabular-nums">{rule.noDataTimeoutMin} min</strong>
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
