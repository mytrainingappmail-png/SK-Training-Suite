import { describe, expect, it } from 'vitest';
import { labelOf, rulesFor } from '../settingsRules';

describe('Company Controls helpers', () => {
  it('makes a readable name', () => {
    expect(labelOf('live_top_enabled')).toBe('Live top enabled');
    expect(labelOf('min_f2f')).toBe('Minimum Face-to-face');
  });
  it('reads a list of choices from a CHECK rule', () => {
    const checks = ["CHECK ((paper_release_mode = ANY (ARRAY['release'::text, 'auto'::text, 'off'::text])))"];
    expect(rulesFor('paper_release_mode', checks)).toEqual({ options: ['release', 'auto', 'off'] });
  });
  it('reads min and max', () => {
    expect(rulesFor('keep_count', ['CHECK (((keep_count >= 1) AND (keep_count <= 52)))'])).toEqual({ min: 1, max: 52 });
    expect(rulesFor('auto_distribute_batch_size', ['CHECK ((auto_distribute_batch_size > 0))'])).toEqual({ min: 1 });
  });
  it('ignores rules of other columns', () => {
    expect(rulesFor('daily_limit', ['CHECK ((keep_count >= 1))'])).toEqual({});
  });
});
