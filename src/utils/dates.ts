import { format, formatDistanceToNowStrict, subDays, addDays, addWeeks, addMonths, differenceInCalendarDays, parseISO, startOfDay, endOfDay } from 'date-fns';
import type { DatePreset, DateRangeFilter } from '../types/roadsense';

export function toUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getPresetDateRange(preset: DatePreset, now: Date = new Date()): DateRangeFilter {
  const today = toUtcDateString(now);
  switch (preset) {
    case 'today':
      return { preset, from: today, to: today };
    case '7d':
      return { preset, from: toUtcDateString(subDays(now, 6)), to: today };
    case '14d':
      return { preset, from: toUtcDateString(subDays(now, 13)), to: today };
    case '30d':
      return { preset, from: toUtcDateString(subDays(now, 29)), to: today };
    default:
      return { preset: '14d', from: toUtcDateString(subDays(now, 13)), to: today };
  }
}

export function getPreviousDateRange(range: DateRangeFilter): DateRangeFilter {
  const fromDate = parseISO(`${range.from}T00:00:00.000Z`);
  const toDate = parseISO(`${range.to}T00:00:00.000Z`);
  const spanDays = Math.max(1, differenceInCalendarDays(toDate, fromDate) + 1);
  const prevTo = subDays(fromDate, 1);
  const prevFrom = subDays(prevTo, spanDays - 1);
  return {
    preset: 'custom',
    from: toUtcDateString(prevFrom),
    to: toUtcDateString(prevTo),
  };
}

export function isWithinDateRange(isoTimestamp: string, range: DateRangeFilter): boolean {
  const ts = new Date(isoTimestamp).getTime();
  if (Number.isNaN(ts)) return false;
  const fromMs = new Date(`${range.from}T00:00:00.000Z`).getTime();
  const toMs = new Date(`${range.to}T23:59:59.999Z`).getTime();
  return ts >= fromMs && ts <= toMs;
}

export function formatTimestamp(isoTimestamp: string): string {
  const d = parseISO(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp;
  return format(d, 'dd MMM yyyy, HH:mm');
}

export function formatCompactTimestamp(isoTimestamp: string): string {
  const d = parseISO(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp;
  return format(d, 'dd MMM, HH:mm');
}

export function formatShortDate(isoOrDate: string): string {
  const d = isoOrDate.length === 10 ? parseISO(`${isoOrDate}T00:00:00.000Z`) : parseISO(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return format(d, 'dd MMM');
}

export function formatTimeOnly(isoTimestamp: string): string {
  const d = parseISO(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '';
  return format(d, 'HH:mm');
}

export function formatRelativeTime(isoTimestamp: string, now: Date = new Date()): string {
  const d = parseISO(isoTimestamp);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  const diffSec = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 1000));
  if (diffSec < 45) return 'Just now';
  return `${formatDistanceToNowStrict(d)} ago`
    .replace(' minutes', 'm')
    .replace(' minute', 'm')
    .replace(' hours', 'h')
    .replace(' hour', 'h')
    .replace(' days', 'd')
    .replace(' day', 'd')
    .replace(' seconds', 's')
    .replace(' second', 's');
}

export function formatDateRangeLabel(range: DateRangeFilter): string {
  if (range.preset === 'today') return 'Today';
  if (range.preset === '7d') return 'Last 7 days';
  if (range.preset === '14d') return 'Last 14 days';
  if (range.preset === '30d') return 'Last 30 days';
  return `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`;
}

export function formatDurationMinutes(startedAt: string, endedAt: string): string {
  const ms = Math.max(0, new Date(endedAt).getTime() - new Date(startedAt).getTime());
  const totalMin = Math.round(ms / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
}

export function isSameUtcDay(isoA: string, dateB: Date = new Date()): boolean {
  const a = startOfDay(parseISO(isoA)).getTime();
  const bStart = startOfDay(dateB).getTime();
  const bEnd = endOfDay(dateB).getTime();
  return a >= bStart && a <= bEnd;
}

export function computeNextRunAt(
  frequency: 'Daily' | 'Weekly' | 'Monthly',
  now: Date = new Date()
): string {
  if (frequency === 'Daily') {
    const next = addDays(now, 1);
    next.setUTCHours(7, 0, 0, 0);
    return next.toISOString();
  }
  if (frequency === 'Weekly') {
    const next = addWeeks(now, 1);
    next.setUTCHours(8, 0, 0, 0);
    return next.toISOString();
  }
  const next = addMonths(now, 1);
  next.setUTCDate(1);
  next.setUTCHours(8, 0, 0, 0);
  return next.toISOString();
}
