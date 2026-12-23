// One call to the "call-audio" edge function (platform owner only): script, speech, hinglish, scenes.
import { supabase } from '../lib/supabase';

export async function callAudio(body: Record<string, unknown>): Promise<Record<string, string>> {
  let { data, error } = await supabase.functions.invoke('call-audio', { body });
  // the Hinglish words cost no voice quota and the AI is often only slow for a moment: try once more by ourselves
  const status = (error as { context?: Response } | null)?.context?.status;
  if (body.action === 'hinglish' && (status === 502 || status === 504)) ({ data, error } = await supabase.functions.invoke('call-audio', { body }));
  if (error) {
    const context = (error as { context?: Response }).context;
    const message = context ? await context.json().then((j) => j?.error as string | undefined).catch(() => undefined) : undefined;
    throw new Error(message ?? 'The audio service could not be reached. Please try again.');
  }
  return data as Record<string, string>;
}
