import React, { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  Download,
  Gauge,
  HardDrive,
  Radio,
  RefreshCw,
  Satellite,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { PageSkeleton } from '../components/LoadingSkeleton';
import { useAppContext } from '../providers/AppDataProvider';
import { useDevices, useSettings } from '../hooks/useAppHooks';
import type { EdgeDevice } from '../types/roadsense';
import { formatRelativeTime, formatTimestamp } from '../utils/dates';
import { roleRestrictionTooltip } from '../utils/rbac';

export const DevicesView: React.FC = () => {
  const { permissions, addToast } = useAppContext();
  const { devices, syncLogs, isLoading, forceSync, toggleNetwork, isSyncing } = useDevices();
  const { settings, toggleDemoMode } = useSettings();

  const offlineDevices = useMemo(() => devices.filter((d) => !d.online), [devices]);
  const totalQueued = useMemo(
    () => devices.reduce((sum, d) => sum + d.localQueue.length, 0),
    [devices]
  );

  const handleDownloadTelemetry = (device: EdgeDevice) => {
    const storagePct = Math.round((device.storageUsedGb / device.storageTotalGb) * 100);
    const lines = [
      `RoadSense Edge Telemetry Log`,
      `Generated: ${new Date().toISOString()}`,
      `Device: ${device.name} (${device.id})`,
      `Bus Unit: ${device.busId}`,
      `Hardware Model: ${device.model}`,
      `Network State: ${device.online ? 'ONLINE' : 'OFFLINE'}`,
      `GPS Fix: ${device.gpsFix} (${device.lastPosition.lat.toFixed(5)}, ${device.lastPosition.lng.toFixed(5)})`,
      `Camera Status: ${device.cameraStatus}`,
      `Compute: CPU ${device.cpuLoadPct}% | GPU ${device.gpuLoadPct}% | ${device.inferenceFps} FPS`,
      `Storage Used: ${device.storageUsedGb} GB / ${device.storageTotalGb} GB (${storagePct}%)`,
      `Queued Local Events: ${device.localQueue.length}`,
      `Last Seen: ${device.lastSeenAt}`,
      `Last Sync: ${device.lastSyncAt}`,
      `---`,
      `Device Runtime Logs:`,
      ...device.logs.map((l) => `  ${l}`),
      `---`,
      `Queued Event IDs:`,
      ...(device.localQueue.length > 0
        ? device.localQueue.map(
            (e) =>
              `  - ${e.id} | ${e.damageType} | ${e.severity} | conf=${e.confidence} | ${e.roadName} | ${e.detectedAt}`
          )
        : ['  (empty)']),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${device.id.toLowerCase()}-telemetry.log`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addToast('success', `Downloaded telemetry log for ${device.name}.`);
  };

  if (isLoading || !settings) {
    return <PageSkeleton cards={2} />;
  }

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Header + Demo Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-light-on-surface dark:text-dark-on-surface">
            Edge Devices &amp; Fleet Sync
          </h1>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 tabular-nums">
            {devices.length - offlineDevices.length} of {devices.length} online · {totalQueued}{' '}
            events queued across fleet · Batch size {settings.batchSize} ({settings.syncInterval})
          </p>
        </div>

        <div className="flex items-center gap-3 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Radio
              className={`w-4 h-4 ${
                settings.demoMode
                  ? 'text-emerald-500 animate-pulse'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            />
            <div>
              <div className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                Demo Mode Simulator
              </div>
              <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {settings.demoMode
                  ? 'Generating route detections & syncing batches'
                  : 'Paused — toggle to simulate live buses'}
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.demoMode}
            aria-label="Toggle Demo mode edge simulator"
            disabled={!permissions.canControlDevices}
            title={
              permissions.canControlDevices
                ? 'Enable or pause simulated edge detections and batch uploads'
                : roleRestrictionTooltip('control edge simulation', 'Engineer')
            }
            onClick={() => toggleDemoMode(!settings.demoMode)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              settings.demoMode ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                settings.demoMode ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Derived Offline Warning Banner */}
      {offlineDevices.length > 0 && (
        <div
          role="alert"
          className="rounded-xl px-4 py-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>
                {offlineDevices.length} edge unit{offlineDevices.length === 1 ? '' : 's'} offline:
              </strong>{' '}
              {offlineDevices
                .map((d) => `${d.name} (${d.busId}, ${d.localQueue.length} queued)`)
                .join(', ')}
              . Detections remain buffered locally until cellular link returns.
            </span>
          </div>
        </div>
      )}

      {/* Device Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {devices.map((device) => {
          const queuedCount = device.localQueue.length;
          const queueFillPct = Math.min(
            100,
            Math.round((queuedCount / Math.max(1, settings.batchSize)) * 100)
          );
          const storagePct = Math.round((device.storageUsedGb / device.storageTotalGb) * 100);
          return (
            <div
              key={device.id}
              className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 space-y-4"
            >
              {/* Top Row */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface">
                      {device.name}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        device.online
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {device.online ? (
                        <Wifi className="w-3 h-3" />
                      ) : (
                        <WifiOff className="w-3 h-3" />
                      )}
                      {device.online ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 font-mono">
                    {device.id} · {device.busId} · {device.model}
                  </p>
                </div>

                <div className="text-right text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <div>
                    Last sync:{' '}
                    <strong className="text-light-on-surface dark:text-dark-on-surface">
                      {formatRelativeTime(device.lastSyncAt)}
                    </strong>
                  </div>
                  <div className="text-[11px] mt-0.5">
                    Seen {formatRelativeTime(device.lastSeenAt)}
                  </div>
                </div>
              </div>

              {/* Telemetry Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-light-surface-container/60 dark:bg-dark-surface-container/60">
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1">
                    <Cpu className="w-3 h-3" /> CPU / GPU
                  </div>
                  <div className="text-sm font-bold font-mono text-light-on-surface dark:text-dark-on-surface mt-1 tabular-nums">
                    {device.cpuLoadPct}% / {device.gpuLoadPct}%
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-light-surface-container/60 dark:bg-dark-surface-container/60">
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1">
                    <Gauge className="w-3 h-3" /> Inference
                  </div>
                  <div className="text-sm font-bold font-mono text-light-on-surface dark:text-dark-on-surface mt-1 tabular-nums">
                    {device.inferenceFps} FPS
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-light-surface-container/60 dark:bg-dark-surface-container/60">
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1">
                    <Camera className="w-3 h-3" /> Camera
                  </div>
                  <div className="text-xs font-bold text-light-on-surface dark:text-dark-on-surface mt-1 truncate">
                    {device.cameraStatus}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-light-surface-container/60 dark:bg-dark-surface-container/60">
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1">
                    <HardDrive className="w-3 h-3" /> NVMe Disk
                  </div>
                  <div className="text-sm font-bold font-mono text-light-on-surface dark:text-dark-on-surface mt-1 tabular-nums">
                    {storagePct}%
                  </div>
                </div>
              </div>

              {/* Local Queue Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-light-on-surface dark:text-dark-on-surface">
                    Local Buffer Queue
                  </span>
                  <span className="font-mono font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {queuedCount} pending (batch limit {settings.batchSize})
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      !device.online
                        ? 'bg-amber-500'
                        : queuedCount > 0
                        ? 'bg-light-primary dark:bg-dark-primary'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${queuedCount === 0 ? 4 : queueFillPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="flex items-center gap-1 font-mono tabular-nums">
                    <Satellite className="w-3 h-3" />
                    {device.gpsFix}: {device.lastPosition.lat.toFixed(4)},{' '}
                    {device.lastPosition.lng.toFixed(4)}
                  </span>
                  {device.retryAttempt > 0 && (
                    <span className="text-amber-700 dark:text-amber-300 font-medium">
                      Backoff retries: {device.retryAttempt}
                    </span>
                  )}
                </div>
              </div>

              {/* Device Controls */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  disabled={!permissions.canControlDevices || !device.online || isSyncing}
                  title={
                    !permissions.canControlDevices
                      ? roleRestrictionTooltip('force device sync', 'Engineer')
                      : !device.online
                      ? 'Device is offline — restore network connection before syncing'
                      : 'Upload queued detections immediately'
                  }
                  onClick={() => void forceSync(device.id)}
                  className="px-3 py-2 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary hover:bg-light-primary-hover transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  Force Sync
                </button>

                <button
                  type="button"
                  disabled={!permissions.canControlDevices}
                  title={
                    permissions.canControlDevices
                      ? device.online
                        ? 'Simulate cellular outage on this bus unit'
                        : 'Restore simulated cellular link'
                      : roleRestrictionTooltip('simulate device network outages', 'Engineer')
                  }
                  onClick={() => void toggleNetwork(device.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
                    device.online
                      ? 'border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                      : 'border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                  }`}
                >
                  {device.online ? (
                    <>
                      <WifiOff className="w-3.5 h-3.5" />
                      Simulate Network Drop
                    </>
                  ) : (
                    <>
                      <Wifi className="w-3.5 h-3.5" />
                      Restore Network
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadTelemetry(device)}
                  className="ml-auto px-3 py-2 rounded-lg text-xs font-medium border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Telemetry (.log)
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Sync History Log Table */}
      <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
          <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
            <Activity className="w-4 h-4 text-light-primary dark:text-dark-primary" />
            Batch Sync History
          </h2>
          <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
            {syncLogs.length} recent transfers
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container/60 dark:bg-dark-surface-container/60 border-b border-light-outline-variant dark:border-dark-outline-variant text-[11px] uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <th className="py-2.5 px-4 font-semibold">Timestamp (UTC)</th>
                <th className="py-2.5 px-4 font-semibold">Device</th>
                <th className="py-2.5 px-4 font-semibold">Batch Size</th>
                <th className="py-2.5 px-4 font-semibold">Result</th>
                <th className="py-2.5 px-4 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-xs">
              {syncLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    No batch uploads recorded yet. Trigger Force Sync or enable Demo mode.
                  </td>
                </tr>
              ) : (
                syncLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-light-surface-container/40 dark:hover:bg-dark-surface-container/40"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                      {log.deviceLabel}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-light-on-surface dark:text-dark-on-surface">
                      {log.batchSize} events
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                          log.result === 'Success'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : log.result === 'Failed'
                            ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {log.result === 'Success' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {log.result}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {log.message || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
