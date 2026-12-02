import { useMemo, useState } from 'react';
import { Compass, MapPin, Navigation, Truck, Warehouse } from 'lucide-react';
import type { Device, Site, TelemetryReading } from '../shared/coldchain';

interface FleetMapViewProps {
  sites: Site[];
  devices: Device[];
  readings: TelemetryReading[];
}

// Deterministic lat/lng bounds covering Mumbai-Pune-Bengaluru India Cold Corridor with generous margins
const MIN_LAT = 11.8;
const MAX_LAT = 20.1;
const MIN_LNG = 71.0;
const MAX_LNG = 79.4;

function projectCoord(lat: number, lng: number, width = 820, height = 430) {
  const x = ((lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * (width - 140) + 70;
  const y = height - (((lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * (height - 100) + 50);
  return { x, y };
}

const PIN_OFFSETS: Record<string, { dx: number; dy: number }> = {
  'CG-MUM-01': { dx: 14, dy: -28 },
  'CG-MUM-02': { dx: -156, dy: -4 },
  'CG-PUN-01': { dx: 14, dy: -26 },
  'CG-TRK-8821': { dx: 14, dy: 10 },
  'CG-BLR-01': { dx: -158, dy: -12 },
};

export function FleetMapView({ sites, devices, readings }: FleetMapViewProps) {
  const geoDevices = useMemo(
    () => devices.filter((d) => d.lat !== null && d.lng !== null),
    [devices]
  );

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    geoDevices.find((d) => d.speedKmh !== null)?.id ?? geoDevices[0]?.id ?? ''
  );
  const [zoom, setZoom] = useState<number>(1);

  const selectedDevice = useMemo(
    () => geoDevices.find((d) => d.id === selectedDeviceId) ?? geoDevices[0],
    [geoDevices, selectedDeviceId]
  );

  const truckTrail = useMemo(() => {
    if (!selectedDevice) return [];
    return readings
      .filter((r) => r.deviceId === selectedDevice.id && r.lat !== null && r.lng !== null)
      .slice(-24)
      .map((r) => ({
        ...projectCoord(r.lat!, r.lng!),
        tempC: r.tempC,
        buffered: r.buffered,
        ts: r.ts,
      }));
  }, [readings, selectedDevice]);

  const trailPoints = truckTrail.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Fleet Telematics & Facility Geospatial View
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live 4G Cat-1 + NEO-M8 GPS reefer corridors and stationary LoRaWAN cold-storage hubs
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            Zoom Out
          </button>
          <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            {(zoom * 100).toFixed(0)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            Zoom In
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Vector Corridor Map */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
            <svg
              viewBox="0 0 820 430"
              className="h-[380px] w-full select-none"
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center', transition: 'transform 180ms ease-out' }}
              role="img"
              aria-label="CryoGrid Fleet and Warehouse Geospatial Map"
            >
              {/* Subtle Coordinate Grid */}
              <defs>
                <pattern id="geoGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="820" height="430" fill="#0b1220" />
              <rect width="820" height="430" fill="url(#geoGrid)" />

              {/* Highway NH-48 Spine (Mumbai -> Pune -> Bengaluru) */}
              <path
                d="M 135 90 Q 210 120 250 140 T 620 355"
                fill="none"
                stroke="#334155"
                strokeWidth="3"
                strokeDasharray="6 5"
              />
              <text x="58" y="40" fill="#64748b" fontSize="10" fontFamily="JetBrains Mono, monospace">
                NH-48 Mumbai–Pune Express Corridor
              </text>
              <text x="480" y="395" fill="#64748b" fontSize="10" fontFamily="JetBrains Mono, monospace">
                BLR Electronic City Biotech Hub
              </text>

              {/* Selected Vehicle Route Trail */}
              {truckTrail.length > 1 && (
                <polyline
                  points={trailPoints}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Tunnel Backfill Dots on Trail */}
              {truckTrail
                .filter((p) => p.buffered)
                .map((p, idx) => (
                  <circle key={idx} cx={p.x} cy={p.y} r="3.5" fill="#f59e0b" />
                ))}

              {/* Device Pins */}
              {geoDevices.map((d) => {
                const { x, y } = projectCoord(d.lat!, d.lng!);
                const offset = PIN_OFFSETS[d.id] ?? { dx: 14, dy: -12 };
                const isSelected = d.id === selectedDevice?.id;
                const fill =
                  d.status === 'CRITICAL'
                    ? '#dc2626'
                    : d.status === 'WARNING'
                      ? '#d97706'
                      : '#16a34a';

                return (
                  <g
                    key={d.id}
                    transform={`translate(${x}, ${y})`}
                    className="cursor-pointer"
                    onClick={() => setSelectedDeviceId(d.id)}
                  >
                    {isSelected && <circle r="18" fill={fill} fillOpacity="0.22" stroke={fill} strokeWidth="1.5" />}
                    <circle r="7.5" fill={fill} stroke="#f8fafc" strokeWidth="2" />
                    <rect
                      x={offset.dx}
                      y={offset.dy}
                      width="144"
                      height="24"
                      rx="5"
                      fill="#0f172a"
                      fillOpacity="0.94"
                      stroke={isSelected ? '#38bdf8' : '#334155'}
                      strokeWidth="1"
                    />
                    <text x={offset.dx + 8} y={offset.dy + 15} fill="#f8fafc" fontSize="10" fontFamily="JetBrains Mono, monospace">
                      {d.id} · {d.lastTempC.toFixed(1)}°C
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span>Blue Path: Active 4G GPS Route</span>
              <span>Amber Dots: Tunnel Offline SPIFFS Backfill</span>
            </div>
            <span className="font-mono">CRS: WGS84 Lat/Lng</span>
          </div>
        </div>

        {/* Selected Vehicle / Facility Telemetry Card */}
        <div className="space-y-4">
          {selectedDevice && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {selectedDevice.speedKmh !== null ? 'In-Transit Refrigerated Truck' : 'Stationary Cold Facility'}
                  </div>
                  <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white">
                    {selectedDevice.name}
                  </h3>
                </div>
                {selectedDevice.speedKmh !== null ? (
                  <Truck className="h-5 w-5 text-sky-600 shrink-0" />
                ) : (
                  <Warehouse className="h-5 w-5 text-slate-600 shrink-0" />
                )}
              </div>

              <dl className="mt-4 space-y-2.5 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Site Assignment</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">
                    {sites.find((s) => s.id === selectedDevice.siteId)?.name ?? selectedDevice.siteId}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Cargo / Chamber Temp</dt>
                  <dd
                    className={`font-mono font-semibold tabular-nums ${
                      selectedDevice.status === 'CRITICAL'
                        ? 'text-red-600 dark:text-red-400'
                        : selectedDevice.status === 'WARNING'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {selectedDevice.lastTempC.toFixed(2)} °C
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">GPS Coordinates</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {selectedDevice.lat?.toFixed(4)}, {selectedDevice.lng?.toFixed(4)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Speed / Radio</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {selectedDevice.speedKmh !== null ? `${selectedDevice.speedKmh.toFixed(1)} km/h` : 'Stationary'} · {selectedDevice.connectivity}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Door Reed Switch</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">
                    {selectedDevice.doorOpen ? 'OPEN' : 'Closed & Sealed'}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {/* Selectable Asset List */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200">
              Tracked Nodes ({geoDevices.length})
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {geoDevices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDeviceId(d.id)}
                  className={`flex w-full items-center justify-between px-4 py-3 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                    d.id === selectedDevice?.id ? 'bg-sky-50/70 dark:bg-sky-950/30' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {d.speedKmh !== null ? (
                      <Navigation className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                    ) : (
                      <MapPin className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    )}
                    <div>
                      <div className="font-medium text-slate-900 dark:text-white">{d.id}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{d.name}</div>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-white">{d.lastTempC.toFixed(1)}°C</div>
                    <div className="text-[11px] text-slate-500">{d.status}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
