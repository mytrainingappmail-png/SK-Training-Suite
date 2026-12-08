// Server space numbers for the platform owner: how full the database and the file storage are, and when to raise the alarm.

export interface ServerUsage {
  database_bytes: number;
  files_bytes: number;
  files_count: number;
  buckets: { name: string; bytes: number; files: number }[];
  tables: { name: string; bytes: number }[];
}

export interface ServerLimits {
  database_limit_mb: number;
  files_limit_mb: number;
  warn_percent: number;
  critical_percent: number;
  alert_email: string;
}

export interface Meter {
  label: string;
  usedBytes: number;
  limitBytes: number;
  leftBytes: number;
  percent: number;
  /** 0 = fine, 1 = getting full, 2 = almost full. */
  level: 0 | 1 | 2;
}

const MB = 1024 * 1024;

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(2)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(bytes >= 100 * MB ? 0 : 1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function meter(label: string, usedBytes: number, limitMb: number, limits: ServerLimits): Meter {
  const limitBytes = limitMb * MB;
  const percent = limitBytes > 0 ? (usedBytes / limitBytes) * 100 : 0;
  const level = percent >= limits.critical_percent ? 2 : percent >= limits.warn_percent ? 1 : 0;
  return { label, usedBytes, limitBytes, leftBytes: Math.max(0, limitBytes - usedBytes), percent: Math.round(percent), level };
}

export function meters(usage: ServerUsage, limits: ServerLimits): Meter[] {
  return [
    meter('Database', usage.database_bytes, limits.database_limit_mb, limits),
    meter('Files (videos, pictures, documents)', usage.files_bytes, limits.files_limit_mb, limits),
  ];
}
