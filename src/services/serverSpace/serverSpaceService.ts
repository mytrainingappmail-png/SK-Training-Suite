// Reads / saves the server space screen (platform owner only - the database refuses anyone else).

import { supabase } from '../../lib/supabase';
import type { ServerLimits, ServerUsage } from './serverSpace';

export async function loadServerSpace(): Promise<{ usage: ServerUsage; limits: ServerLimits }> {
  const [usage, limits] = await Promise.all([
    supabase.rpc('platform_server_usage'),
    supabase.from('server_usage_settings').select('database_limit_mb, files_limit_mb, warn_percent, critical_percent, alert_email').maybeSingle(),
  ]);
  if (usage.error) throw new Error(usage.error.message);
  if (limits.error) throw new Error(limits.error.message);
  if (!limits.data) throw new Error('Only the platform owner can see the server space.');
  return { usage: usage.data as ServerUsage, limits: limits.data as ServerLimits };
}

export async function saveServerLimits(limits: ServerLimits): Promise<void> {
  // a changed limit or address starts the alarm afresh
  const { data, error } = await supabase.from('server_usage_settings')
    .update({ ...limits, alert_email: limits.alert_email.trim(), last_alert_level: 0, last_alert_at: null, updated_at: new Date().toISOString() })
    .eq('id', true)
    .select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error('Only the platform owner can change this.');
}

export async function sendTestAlert(): Promise<string> {
  const { data, error } = await supabase.functions.invoke('server-usage-alert', { body: { test: true } });
  if (error) {
    let message = 'The test email could not be sent.';
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) message = body.error;
    } catch { /* keep the sentence above */ }
    throw new Error(message);
  }
  return String(data?.message ?? 'Sent.');
}
