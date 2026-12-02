import { useState } from 'react';
import { ArrowRight, Check, CheckSquare, Copy, FileDown, Layers, Square } from 'lucide-react';
import { downloadArchitectureMarkdown, type BlueprintPayload } from '../api/client';

interface BlueprintArchitectureViewProps {
  blueprint: BlueprintPayload | null;
}

export function BlueprintArchitectureView({ blueprint }: BlueprintArchitectureViewProps) {
  const [selectedStageId, setSelectedStageId] = useState<'MVP' | 'PILOT' | 'TOP_END'>('MVP');
  const [selectedArtifactKey, setSelectedArtifactKey] = useState<'firmware' | 'database' | 'docker' | 'mosquitto'>('firmware');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [completedMilestones, setCompletedMilestones] = useState<Record<string, boolean>>({
    'MVP-0': true,
    'MVP-1': true,
    'MVP-2': true,
  });

  if (!blueprint) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  const activeStage = blueprint.stages.find((s) => s.id === selectedStageId) ?? blueprint.stages[0];
  const activeArtifact = blueprint.artifacts[selectedArtifactKey];

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
  };

  const toggleMilestone = (id: string) => {
    setCompletedMilestones((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-8">
      {/* Header & Architecture Doc Download */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Startup Master Technical Architecture & Implementation Blueprint
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Production architecture from sensor hardware to Next.js/Vercel, Node/FastAPI, TimescaleDB, and AWS IoT
          </p>
        </div>
        <button
          type="button"
          onClick={downloadArchitectureMarkdown}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0"
        >
          <FileDown className="h-4 w-4" />
          Download Architecture Doc (.md)
        </button>
      </div>

      {/* End-to-End Data Flow Topology */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          End-to-End Cold-Chain Data Flow
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-7">
          {blueprint.dataFlow.map((node, index) => (
            <div key={node.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center justify-between gap-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{node.title}</div>
                {index < blueprint.dataFlow.length - 1 && (
                  <ArrowRight className="hidden h-3.5 w-3.5 text-slate-400 lg:block shrink-0" />
                )}
              </div>
              <div className="mt-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">{node.detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Comprehensive Technical Architecture Document Sections */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-600" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Recommended Production Stack & System Integration Specification
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {blueprint.architectureSections.map((sec) => (
            <article
              key={sec.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                {sec.number}. {sec.title}
              </div>
              <div className="mt-1.5 font-mono text-xs font-medium text-slate-900 dark:text-white">
                {sec.recommendedStack}
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {sec.summary}
              </p>

              <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  How Components Integrate:
                </div>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  {sec.integrationFlow.map((step, i) => (
                    <li key={i}>• {step}</li>
                  ))}
                </ul>
              </div>

              <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                <strong className="text-slate-800 dark:text-slate-200">Trade-off:</strong> {sec.tradeoffs}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Stage-by-Stage Execution Plan (MVP -> Pilot -> Top-End) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Staged Execution Roadmap (Do Not Adopt Everything at Once)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select a stage to inspect layer choices and track startup execution milestones.
            </p>
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {blueprint.stages.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStageId(st.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedStageId === st.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                {activeStage.label} · {activeStage.timeline}
              </h4>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{activeStage.summary}</p>

            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {activeStage.layers.map((l) => (
                <div key={l.layer} className="grid grid-cols-1 gap-1 px-4 py-2.5 text-xs sm:grid-cols-3 sm:gap-3">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">{l.layer}</div>
                  <div className="font-mono text-sky-700 dark:text-sky-400">{l.choice}</div>
                  <div className="text-slate-600 dark:text-slate-400">{l.rationale}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Execution Checklist
            </div>
            <div className="mt-3 space-y-2.5">
              {activeStage.milestones.map((m, idx) => {
                const key = `${activeStage.id}-${idx}`;
                const checked = Boolean(completedMilestones[key]);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleMilestone(key)}
                    className="flex w-full items-start gap-2.5 text-left text-xs text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                  >
                    {checked ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 text-slate-400 shrink-0" />
                    )}
                    <span className={checked ? 'line-through opacity-65' : ''}>{m}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Production Starter Code Workbench */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Ready-to-Deploy Stack Artifacts (Firmware, TimescaleDB, Docker, Mosquitto)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{activeArtifact.title}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'firmware', label: 'ESP32 Firmware (C++)' },
                { key: 'database', label: 'TimescaleDB SQL' },
                { key: 'docker', label: 'Docker Compose' },
                { key: 'mosquitto', label: 'Mosquitto TLS' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSelectedArtifactKey(tab.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedArtifactKey === tab.key
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative bg-slate-950 p-4 text-slate-100 rounded-b-xl">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span className="font-mono">{activeArtifact.filename}</span>
            <button
              type="button"
              onClick={() => handleCopy(selectedArtifactKey, activeArtifact.code)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {copiedKey === selectedArtifactKey ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === selectedArtifactKey ? 'Copied' : 'Copy Code'}
            </button>
          </div>
          <pre className="max-h-[360px] overflow-auto font-mono text-xs leading-relaxed text-slate-200">
            {activeArtifact.code}
          </pre>
        </div>
      </section>
    </div>
  );
}
