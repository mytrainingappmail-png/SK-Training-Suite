import { describe, expect, it } from 'vitest';
import { formatBytes, meters } from './serverSpace';

const MB = 1024 * 1024;
const limits = { database_limit_mb: 500, files_limit_mb: 1024, warn_percent: 70, critical_percent: 90, alert_email: '' };
const usage = (db: number, files: number) => ({ database_bytes: db * MB, files_bytes: files * MB, files_count: 1, buckets: [], tables: [] });

describe('server space', () => {
  it('says how much is used and left', () => {
    const [db, files] = meters(usage(52, 269), limits);
    expect(db).toMatchObject({ percent: 10, level: 0, leftBytes: 448 * MB });
    expect(files).toMatchObject({ percent: 26, level: 0 });
  });
  it('raises the alarm at the owner\'s levels', () => {
    expect(meters(usage(350, 0), limits)[0].level).toBe(1);
    expect(meters(usage(450, 0), limits)[0].level).toBe(2);
    expect(meters(usage(600, 0), limits)[0].leftBytes).toBe(0);
  });
  it('writes sizes in plain units', () => {
    expect(formatBytes(512 * 1024)).toBe('512 KB');
    expect(formatBytes(52 * MB)).toBe('52.0 MB');
    expect(formatBytes(1536 * MB)).toBe('1.50 GB');
  });
});
