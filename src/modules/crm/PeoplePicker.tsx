import type { CrmPerson } from '../../types/crm';

/** Tick one or more people. Several ticked = leads are shared out among them in turn. */
export default function PeoplePicker({ people, chosen, onChange }: { people: CrmPerson[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  if (!people.length) return <p className="text-sm text-slate-500">No one has CRM access yet. Give access in Team &amp; Settings.</p>;
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);
  return (
    <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1">
      {people.map((p) => (
        <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-slate-800 hover:bg-slate-50">
          <input type="checkbox" checked={chosen.includes(p.id)} onChange={() => toggle(p.id)} />
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
          <span className="text-xs text-slate-400">{p.code}</span>
        </label>
      ))}
    </div>
  );
}
