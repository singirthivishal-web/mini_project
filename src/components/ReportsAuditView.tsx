import { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import {
  api,
  exportCompliancePdf,
  exportReadingsCsv,
  type ComplianceReportPayload,
} from '../api/client';
import type { AuditLogEntry, Site } from '../shared/coldchain';

interface ReportsAuditViewProps {
  sites: Site[];
  initialSiteId?: string;
  auditLogs: AuditLogEntry[];
}

export function ReportsAuditView({ sites, initialSiteId, auditLogs }: ReportsAuditViewProps) {
  const [selectedSiteId, setSelectedSiteId] = useState<string>(initialSiteId || sites[0]?.id || '');
  const [report, setReport] = useState<ComplianceReportPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSiteId) setSelectedSiteId(initialSiteId);
  }, [initialSiteId]);

  useEffect(() => {
    if (!selectedSiteId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getComplianceReport(selectedSiteId)
      .then((data) => {
        if (!cancelled) setReport(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load compliance report');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSiteId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            ICH / GDP Compliance Reports & Audit Trail
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Audit-ready Mean Kinetic Temperature (MKT), excursion correlation, and immutable operator history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Select site for compliance report"
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            className="min-h-[40px] max-w-[230px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!report}
            onClick={() => report && exportCompliancePdf(report)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0"
          >
            <FileDown className="h-4 w-4" />
            Download Signed PDF
          </button>

          <button
            type="button"
            disabled={!report}
            onClick={() => report && exportReadingsCsv(report.site.name, report.readings)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
          ))}
        </div>
      ) : (
        report && (
          <>
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs text-slate-500 dark:text-slate-400">Mean Kinetic Temperature</div>
                <div className="mt-2 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
                  {report.mktC !== null ? `${report.mktC.toFixed(2)}°C` : '—'}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Target: {report.site.minTempC}°C to {report.site.maxTempC}°C
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs text-slate-500 dark:text-slate-400">In-Spec Compliance</div>
                <div className="mt-2 font-mono text-3xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {report.excursion.compliancePct.toFixed(1)}%
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {report.excursion.totalReadings} audited intervals
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs text-slate-500 dark:text-slate-400">Excursion Duration</div>
                <div className="mt-2 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
                  {report.excursion.excursionMinutes}m
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Longest continuous streak: {report.excursion.longestStreakMinutes}m
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs text-slate-500 dark:text-slate-400">Q10 Shelf-Life Margin</div>
                <div className="mt-2 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
                  {report.shelfLife.remainingPct}%
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Status: {report.shelfLife.riskLabel}</span>
                </div>
              </div>
            </section>
          </>
        )
      )}

      {/* Immutable Audit Trail */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Immutable Compliance & Operations Audit Log
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Captures provisioning, threshold rule modifications, OTA verification, acknowledgements, and backfills.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-5 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-900 dark:text-white">
                    {log.actor}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-sky-700 dark:text-sky-400">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                    {log.targetId}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {log.details}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
