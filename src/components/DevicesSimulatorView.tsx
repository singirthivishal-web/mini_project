import { useState, type FormEvent } from 'react';
import { Cpu, HardDriveDownload, Plus, Radio, RotateCcw, Send, UploadCloud } from 'lucide-react';
import type { Device, Site } from '../shared/coldchain';

interface DevicesSimulatorViewProps {
  sites: Site[];
  devices: Device[];
  onProvisionDevice: (payload: {
    id: string;
    siteId: string;
    name: string;
    hardwareProfile: Device['hardwareProfile'];
    connectivity: Device['connectivity'];
  }) => Promise<{ device: Device; provisionedApiKey: string }>;
  onIngestTelemetry: (payload: {
    deviceId: string;
    tempC: number;
    humidityPct: number;
    doorOpen: boolean;
    batteryMv: number;
    rssiDbm: number;
  }) => Promise<void>;
  onIngestBackfill: (deviceId: string) => Promise<number>;
  onTriggerOta: (deviceId: string, version: string, simulateRollback: boolean) => Promise<void>;
}

export function DevicesSimulatorView({
  sites,
  devices,
  onProvisionDevice,
  onIngestTelemetry,
  onIngestBackfill,
  onTriggerOta,
}: DevicesSimulatorViewProps) {
  const [simDeviceId, setSimDeviceId] = useState<string>(devices[0]?.id ?? '');
  const selectedDevice = devices.find((d) => d.id === simDeviceId) ?? devices[0];

  const [simTempC, setSimTempC] = useState<string>(selectedDevice ? String(selectedDevice.lastTempC) : '5.2');
  const [simHumidity, setSimHumidity] = useState<string>('52');
  const [simBatteryMv, setSimBatteryMv] = useState<string>('3820');
  const [simRssiDbm, setSimRssiDbm] = useState<string>('-70');
  const [simDoorOpen, setSimDoorOpen] = useState<boolean>(false);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState<boolean>(false);

  // Provisioning state
  const [newId, setNewId] = useState<string>('');
  const [newSiteId, setNewSiteId] = useState<string>(sites[0]?.id ?? '');
  const [newName, setNewName] = useState<string>('');
  const [newHardware, setNewHardware] = useState<Device['hardwareProfile']>('ESP32 + SHT31 (Wi-Fi)');
  const [newConnectivity, setNewConnectivity] = useState<Device['connectivity']>('Wi-Fi');
  const [provisionedSecret, setProvisionedSecret] = useState<{ id: string; key: string; topic: string } | null>(null);
  const [provError, setProvError] = useState<string | null>(null);

  const handleSelectSimDevice = (id: string) => {
    setSimDeviceId(id);
    const dev = devices.find((d) => d.id === id);
    if (dev) {
      setSimTempC(dev.lastTempC.toFixed(1));
      setSimBatteryMv(String(dev.batteryMv));
      setSimRssiDbm(String(dev.rssiDbm));
      setSimDoorOpen(dev.doorOpen);
    }
  };

  const handleInject = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDevice) return;
    setSimBusy(true);
    setSimFeedback(null);
    try {
      await onIngestTelemetry({
        deviceId: selectedDevice.id,
        tempC: Number(simTempC),
        humidityPct: Number(simHumidity),
        doorOpen: simDoorOpen,
        batteryMv: Number(simBatteryMv),
        rssiDbm: Number(simRssiDbm),
      });
      setSimFeedback(`Ingested MQTT payload for ${selectedDevice.id} (${Number(simTempC).toFixed(1)}°C) and broadcast via WebSocket.`);
    } catch (err) {
      setSimFeedback(err instanceof Error ? err.message : 'Telemetry injection failed');
    } finally {
      setSimBusy(false);
    }
  };

  const handleBackfill = async () => {
    if (!selectedDevice) return;
    setSimBusy(true);
    setSimFeedback(null);
    try {
      const count = await onIngestBackfill(selectedDevice.id);
      setSimFeedback(`Reconciled ${count} offline SPIFFS flash readings chronologically for ${selectedDevice.id}.`);
    } finally {
      setSimBusy(false);
    }
  };

  const handleProvision = async (e: FormEvent) => {
    e.preventDefault();
    setProvError(null);
    setProvisionedSecret(null);
    if (!newId.trim() || !newName.trim()) {
      setProvError('Device ID and Display Name are required.');
      return;
    }
    try {
      const res = await onProvisionDevice({
        id: newId.trim().toUpperCase(),
        siteId: newSiteId,
        name: newName.trim(),
        hardwareProfile: newHardware,
        connectivity: newConnectivity,
      });
      setProvisionedSecret({
        id: res.device.id,
        key: res.provisionedApiKey,
        topic: res.device.mqttTopic,
      });
      setNewId('');
      setNewName('');
    } catch (err) {
      setProvError(err instanceof Error ? err.message : 'Failed to provision node');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Live Hardware & Gateway Telemetry Simulator */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Hardware & MQTT Payload Simulator
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Test live sensor ingestion, door-open excursions, or offline flash ring-buffer backfill.
              </p>
            </div>
            <Radio className="h-5 w-5 text-sky-600 shrink-0" />
          </div>

          <form onSubmit={handleInject} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">Target Sensor Node</span>
                <select
                  value={selectedDevice?.id ?? ''}
                  onChange={(e) => handleSelectSimDevice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id} — {d.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">Temperature (°C)</span>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={simTempC}
                  onChange={(e) => setSimTempC(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">Humidity (%)</span>
                <input
                  type="number"
                  value={simHumidity}
                  onChange={(e) => setSimHumidity(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">Battery (mV)</span>
                <input
                  type="number"
                  value={simBatteryMv}
                  onChange={(e) => setSimBatteryMv(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">RSSI (dBm)</span>
                <input
                  type="number"
                  value={simRssiDbm}
                  onChange={(e) => setSimRssiDbm(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={simDoorOpen}
                  onChange={(e) => setSimDoorOpen(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Reed Switch: Door Open (correlates thermal spike)
              </label>
              <button
                type="button"
                onClick={() => {
                  setSimTempC('11.8');
                  setSimDoorOpen(false);
                }}
                className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
              >
                Preset Critical Spike (+11.8°C)
              </button>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={simBusy}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0"
              >
                <Send className="h-4 w-4" />
                Publish Live Telemetry
              </button>
              <button
                type="button"
                disabled={simBusy}
                onClick={handleBackfill}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
              >
                <HardDriveDownload className="h-4 w-4" />
                Simulate Offline Flash Backfill (6 pts)
              </button>
            </div>

            {simFeedback && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
                {simFeedback}
              </div>
            )}
          </form>
        </section>

        {/* Provision New Sensor Node */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Provision New Hardware Node
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Generates per-device MQTT topic, unique credentials, and calibration tracking.
              </p>
            </div>
            <Cpu className="h-5 w-5 text-slate-500 shrink-0" />
          </div>

          <form onSubmit={handleProvision} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">Device ID</span>
                <input
                  type="text"
                  placeholder="e.g. CG-MUM-04"
                  value={newId}
                  onChange={(e) => setNewId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">Assign to Cold Site</span>
                <select
                  value={newSiteId}
                  onChange={(e) => setNewSiteId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-xs">
              <span className="block font-medium text-slate-700 dark:text-slate-300">Node Display Name</span>
              <input
                type="text"
                placeholder="e.g. Walk-in Chiller Rack 2"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">Hardware BOM Profile</span>
                <select
                  value={newHardware}
                  onChange={(e) => setNewHardware(e.target.value as Device['hardwareProfile'])}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="ESP32 + SHT31 (Wi-Fi)">ESP32 + SHT31 (Wi-Fi)</option>
                  <option value="ESP32 + DS18B20 (Wi-Fi)">ESP32 + DS18B20 (Wi-Fi)</option>
                  <option value="STM32WL + PT100/MAX31865 (LoRaWAN)">STM32WL + PT100/MAX31865 (LoRaWAN)</option>
                  <option value="nRF52 + Glycol Probe (LoRaWAN + BLE)">nRF52 + Glycol Probe (LoRaWAN + BLE)</option>
                  <option value="4G Cat-1 + NEO-M8 GPS (Vehicle Reefer)">4G Cat-1 + NEO-M8 GPS (Vehicle Reefer)</option>
                </select>
              </label>

              <label className="text-xs">
                <span className="block font-medium text-slate-700 dark:text-slate-300">Connectivity</span>
                <select
                  value={newConnectivity}
                  onChange={(e) => setNewConnectivity(e.target.value as Device['connectivity'])}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="Wi-Fi">Wi-Fi</option>
                  <option value="LoRaWAN">LoRaWAN</option>
                  <option value="4G Cat-1">4G Cat-1</option>
                  <option value="NB-IoT">NB-IoT</option>
                </select>
              </label>
            </div>

            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Provision Node & Issue Credentials
            </button>

            {provError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                {provError}
              </div>
            )}

            {provisionedSecret && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                <div className="font-semibold">Provisioned {provisionedSecret.id}</div>
                <div className="mt-1 font-mono break-all">MQTT Topic: {provisionedSecret.topic}</div>
                <div className="mt-0.5 font-mono break-all">Device Key: {provisionedSecret.key}</div>
              </div>
            )}
          </form>
        </section>
      </div>

      {/* Fleet Firmware OTA & Calibration Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Device Fleet, Signed OTA Updates & Calibration Ledger
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ESP-IDF signed OTA campaigns verify dual-partition boot and auto-roll back if watchdog checks fail.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Device / Topic</th>
                <th className="px-4 py-3">API Key Preview</th>
                <th className="px-4 py-3">Firmware</th>
                <th className="px-4 py-3">OTA State</th>
                <th className="px-4 py-3">Calibration Due</th>
                <th className="px-5 py-3 text-right">OTA Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {devices.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-slate-900 dark:text-white">{d.id} · {d.name}</div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{d.mqttTopic}</div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                    {d.apiKeyPreview}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-800 dark:text-slate-200">
                    {d.fwVersion}
                  </td>
                  <td className="px-4 py-3.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {d.otaStatus}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {d.calibrationDueAt.slice(0, 10)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onTriggerOta(d.id, 'v2.5.0-signed', false)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
                      >
                        <UploadCloud className="h-3.5 w-3.5" />
                        Deploy v2.5.0
                      </button>
                      <button
                        type="button"
                        onClick={() => onTriggerOta(d.id, 'v2.5.1-rc', true)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Test Rollback
                      </button>
                    </div>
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
