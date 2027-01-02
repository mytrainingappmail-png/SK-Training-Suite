// "My designs": a part of a page the writer saved to use again. One list per company (table content_designs);
// the database fills in the company and who saved it, and keeps other companies out.

import { supabase } from '../../lib/supabase';

export const DESIGN_NAME_MAX = 60;
export const DESIGN_HTML_MAX = 200_000;

export interface DesignName { id: string; name: string }

export async function listDesigns(): Promise<DesignName[]> {
  const { data, error } = await supabase.from('content_designs').select('id, name').order('created_at', { ascending: false }).limit(100);
  if (error) throw new Error('Your designs could not be loaded. Please try again.');
  return (data ?? []) as DesignName[];
}

export async function designHtml(id: string): Promise<string> {
  const { data, error } = await supabase.from('content_designs').select('html').eq('id', id).single();
  if (error || !data) throw new Error('This design could not be opened. Please try again.');
  return (data as { html: string }).html;
}

export async function saveDesign(name: string, html: string): Promise<void> {
  if (html.length > DESIGN_HTML_MAX) throw new Error('This part is too big to save. Select a smaller part.');
  const { error } = await supabase.from('content_designs').insert({ name: name.trim().slice(0, DESIGN_NAME_MAX), html });
  if (error) throw new Error('Not saved. Please try again.');
}

export async function deleteDesign(id: string): Promise<void> {
  const { data, error } = await supabase.from('content_designs').delete().eq('id', id).select('id');
  if (error) throw new Error('Not deleted. Please try again.');
  if (!data?.length) throw new Error('Only the person who saved it, or the company admin, can delete it.');
}
