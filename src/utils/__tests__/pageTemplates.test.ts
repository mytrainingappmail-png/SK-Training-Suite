import { describe, expect, it } from 'vitest';
import { PAGE_TEMPLATES, checklistHtml } from '../../components/shared/pageTemplates';
import { listKey } from '../../components/shared/checklistReader';

describe('page templates and checklists', () => {
  it('offers the three ready-made pages', () => {
    expect(PAGE_TEMPLATES.map((t) => t.id)).toEqual(['sales-script', 'project-note', 'daily-plan']);
    for (const t of PAGE_TEMPLATES) expect(t.html.startsWith('<h2>')).toBe(true);
  });

  it('writes a checklist the editor and reader both understand', () => {
    const html = checklistHtml(['Call', 'Visit']);
    expect(html).toContain('data-type="taskList"');
    expect(html.match(/data-type="taskItem"/g)).toHaveLength(2);
  });

  it('remembers ticks per list by its words', () => {
    expect(listKey('Call Visit')).toBe(listKey('Call Visit'));
    expect(listKey('Call Visit')).not.toBe(listKey('Call Visit again'));
  });
});
