import { afterEach, describe, expect, it, vi } from 'vitest';
import { arm, isWriteRequest, onSaveNotice, pressKind, trackedFetch, type SaveNotice } from '../saveFeedback';

const api = 'https://x.supabase.co';

describe('which presses and requests count as saving', () => {
  it('reads the button label, icons and + ignored', () => {
    expect(pressKind('Save Script')).toBe('save');
    expect(pressKind('💾 Save all changes')).toBe('save');
    expect(pressKind('+ Add Question')).toBe('save');
    expect(pressKind('🗑 Delete')).toBe('delete');
    expect(pressKind('Preview page')).toBeNull();
    expect(pressKind('Login')).toBeNull();
  });

  it('counts changes, not reading or background notes', () => {
    expect(isWriteRequest(`${api}/rest/v1/scripts`, 'POST')).toBe(true);
    expect(isWriteRequest(`${api}/rest/v1/scripts?id=eq.1`, 'PATCH')).toBe(true);
    expect(isWriteRequest(`${api}/rest/v1/scripts`, 'GET')).toBe(false);
    expect(isWriteRequest(`${api}/rest/v1/rpc/get_dashboard`, 'POST')).toBe(false);
    expect(isWriteRequest(`${api}/rest/v1/rpc/save_quiz`, 'POST')).toBe(true);
    expect(isWriteRequest(`${api}/rest/v1/audit_logs`, 'POST')).toBe(false);
    expect(isWriteRequest(`${api}/rest/v1/editor_drafts`, 'POST')).toBe(false);
    expect(isWriteRequest(`${api}/storage/v1/object/list/course-content`, 'POST')).toBe(false);
    expect(isWriteRequest(`${api}/storage/v1/object/course-content/a.png`, 'POST')).toBe(true);
    expect(isWriteRequest(`${api}/auth/v1/token`, 'POST')).toBe(false);
  });
});

describe('the message', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function run(response: Response, press: boolean) {
    vi.useFakeTimers();
    vi.setSystemTime(press ? 1_000_000 : 9_000_000);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    const seen: SaveNotice[] = [];
    const off = onSaveNotice((n) => seen.push(n));
    if (press) arm('save');
    await trackedFetch(`${api}/rest/v1/scripts`, { method: 'POST' });
    await vi.advanceTimersByTimeAsync(1000);
    off();
    return seen;
  }

  it('says saved after the server accepts a pressed save', async () => {
    const seen = await run(new Response(null, { status: 201 }), true);
    expect(seen).toMatchObject([{ ok: true, text: 'Saved successfully' }]);
  });

  it('says why when the server refuses', async () => {
    const seen = await run(new Response(JSON.stringify({ message: 'Title is required' }), { status: 400 }), true);
    expect(seen).toMatchObject([{ ok: false, text: 'Not saved. Title is required' }]);
  });

  it('stays silent when nobody pressed anything', async () => {
    expect(await run(new Response(null, { status: 201 }), false)).toEqual([]);
  });
});
