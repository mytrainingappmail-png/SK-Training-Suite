// Ready-made page designs for the editor ("Template" button). Each is plain HTML made only of things the editor itself can
// create (headings, tables, boxes, checklists), so everything stays editable after it is put in.

const table = (rows: string[][], head = true) =>
  `<table class="rt-table-bordered-grid"><tbody>${rows.map((r, i) => `<tr>${r.map((c) => (head && i === 0 ? `<th><p>${c}</p></th>` : `<td><p>${c}</p></td>`)).join('')}</tr>`).join('')}</tbody></table>`;
const box = (kind: string, text: string) => `<div data-callout="${kind}" style="margin:12px 0;padding:10px 14px;border-radius:10px;${BOX_STYLE[kind]}"><p>${text}</p></div>`;
export const checklistHtml = (items: string[]) =>
  `<ul data-type="taskList">${items.map((t) => `<li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>${t}</p></div></li>`).join('')}</ul>`;

const BOX_STYLE: Record<string, string> = {
  tip: 'border-left:5px solid #16A34A;background-color:#F0FDF4;color:#14532D',
  important: 'border-left:5px solid #DC2626;background-color:#FEF2F2;color:#7F1D1D',
  remember: 'border-left:5px solid #D97706;background-color:#FFFBEB;color:#78350F',
};

export const PAGE_TEMPLATES: { id: string; label: string; html: string }[] = [
  {
    id: 'sales-script',
    label: '📞 Sales Script',
    html: [
      '<h2>Sales Script</h2>',
      '<h3>1. Opening</h3><p>Good morning, this is [Your name] from [Company]. Is this a good time to talk for two minutes?</p>',
      '<h3>2. Understand the need</h3>',
      table([['Ask', 'Client’s answer'], ['Purpose: living or investment?', ''], ['Budget', ''], ['Preferred location', ''], ['When do you plan to buy?', '']]),
      '<h3>3. Present</h3><p>Based on what you told me, [Project] suits you because …</p>',
      '<h3>4. Handle objections</h3>',
      table([['Client says', 'You answer'], ['It is too expensive', 'I understand. May I show you the payment plan?'], ['I will think about it', 'Of course. What would you like to be sure about?']]),
      '<h3>5. Close</h3><p>Shall we fix a site visit on [day] at [time]?</p>',
      box('tip', 'Listen more than you speak.'),
    ].join(''),
  },
  {
    id: 'project-note',
    label: '🏢 Project Note',
    html: [
      '<h2>Project Note: [Project name]</h2>',
      table([['Detail', 'Information'], ['Developer', ''], ['Location', ''], ['Unit types and sizes', ''], ['Price', ''], ['Payment plan', ''], ['Possession', ''], ['RERA number', '']]),
      '<h3>Key highlights</h3><ul><li><p></p></li><li><p></p></li></ul>',
      '<h3>Nearby places</h3><ul><li><p></p></li></ul>',
      '<h3>Best suited for</h3><p></p>',
      box('important', 'Confirm price and availability before telling the client.'),
    ].join(''),
  },
  {
    id: 'daily-plan',
    label: '🗓 Daily Plan',
    html: [
      '<h2>Daily Plan</h2><p>Name: ________   Date: ________</p>',
      '<h3>Today’s targets</h3>',
      table([['Activity', 'Target', 'Done'], ['Calls', '', ''], ['Follow-ups', '', ''], ['Meetings', '', ''], ['Site visits', '', '']]),
      '<h3>Checklist</h3>',
      checklistHtml(['Check today’s follow-up list', 'Call new leads first', 'Confirm site visits', 'Update client notes', 'Plan tomorrow']),
      box('remember', 'Follow up on the same day.'),
    ].join(''),
  },
];
