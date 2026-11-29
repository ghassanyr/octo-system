export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60_000);

  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const mondayOffset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - mondayOffset);
  return start;
}

export function formatWeek(start: Date): string {
  return start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function weekLabel(iso: string): string {
  return formatWeek(startOfWeek(new Date(iso)));
}

export interface WeekRange {
  from: string;
  to: string;
  label: string;
}

export function weekRange(date: Date, offset = 0): WeekRange {
  const from = startOfWeek(date);
  from.setDate(from.getDate() + offset * 7);
  const to = new Date(from);
  to.setDate(to.getDate() + 7);
  return { from: from.toISOString(), to: to.toISOString(), label: formatWeek(from) };
}

export function weekOptions(count = 8, now = new Date()): WeekRange[] {
  return Array.from({ length: count }, (_, index) => weekRange(now, -index));
}
