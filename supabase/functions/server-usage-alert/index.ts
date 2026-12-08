// supabase/functions/server-usage-alert/index.ts
//
// Server space alarm for the platform owner. Run every morning by the pg_cron job "server-space-daily-check" (service-role
// bearer): emails the address saved on the Server Space screen when the database or the file storage crosses a warning level,
// again when it gets worse, and once a week while it stays high. The owner can also press "Send test email" there.

import { serve } from "https://deno.land/std@0.203.0/http/server.ts";
import { corsHeaders, HttpError, isServiceRoleRequest, jsonResponse, requireEmployeeCaller, serviceClient } from "../_shared/auth.ts";

const MB = 1024 * 1024;
const REPEAT_MS = 7 * 24 * 3600 * 1000;

const size = (b: number) => (b >= 1024 * MB ? `${(b / (1024 * MB)).toFixed(2)} GB` : `${Math.round(b / MB)} MB`);

interface Row { label: string; used: number; limit: number; percent: number; level: number }

async function send(to: string, subject: string, rows: Row[]): Promise<void> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM_EMAIL");
  if (!apiKey || !from) throw new HttpError(500, "Email sending is not set up yet.");
  const lines = rows.map((r) => `<tr>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb">${r.label}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb">${size(r.used)} of ${size(r.limit)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:700;color:${r.level === 2 ? "#b91c1c" : r.level === 1 ? "#b45309" : "#047857"}">${r.percent}% full</td></tr>`).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;padding:20px">
    <h2 style="margin:0 0 8px;color:#0e1c3d">${subject}</h2>
    <table style="border-collapse:collapse;width:100%;font-size:14px;color:#374151">${lines}</table>
    <p style="color:#6b7280;font-size:13px">Open Admin &rarr; Server Space to see what is using the space.</p></div>`;
  const res = await fetch(`${Deno.env.get("RESEND_API_BASE") || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, html }),
  });
  if (!res.ok) {
    console.error("[server-usage-alert] email", res.status, (await res.text()).slice(0, 200));
    throw new HttpError(502, "The email service refused the message. Check the address.");
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const admin = serviceClient();
    const byJob = isServiceRoleRequest(req);
    if (!byJob) {
      const caller = await requireEmployeeCaller(req, admin);
      if (!caller.companyIsOperator) throw new HttpError(403, "Only the platform owner can do this.");
    }

    const [{ data: usage, error: usageError }, { data: s, error: settingsError }] = await Promise.all([
      admin.rpc("platform_server_usage"),
      admin.from("server_usage_settings").select("*").maybeSingle(),
    ]);
    if (usageError || settingsError || !s) throw new HttpError(500, usageError?.message ?? settingsError?.message ?? "Settings are missing.");

    const rows: Row[] = [
      { label: "Database", used: Number(usage.database_bytes), limit: s.database_limit_mb * MB },
      { label: "Files", used: Number(usage.files_bytes), limit: s.files_limit_mb * MB },
    ].map((r) => {
      const percent = Math.round((r.used / r.limit) * 100);
      return { ...r, percent, level: percent >= s.critical_percent ? 2 : percent >= s.warn_percent ? 1 : 0 };
    });
    const level = Math.max(...rows.map((r) => r.level));
    const to = String(s.alert_email ?? "").trim();

    if (!byJob) {
      if (!to) throw new HttpError(400, "Save an email address first.");
      await send(to, "Test: server space report", rows);
      return jsonResponse({ success: true, message: `Test email sent to ${to}.` });
    }

    if (level === 0) {
      await admin.from("server_usage_settings").update({ last_alert_level: 0, last_alert_at: null }).eq("id", true);
      return jsonResponse({ success: true, message: "Space is fine." });
    }
    const recently = s.last_alert_at && Date.now() - new Date(s.last_alert_at).getTime() < REPEAT_MS;
    if (!to || (level <= s.last_alert_level && recently)) return jsonResponse({ success: true, message: "No email needed.", level });
    await send(to, level === 2 ? "ALERT: server space is almost full" : "Warning: server space is getting full", rows);
    await admin.from("server_usage_settings").update({ last_alert_level: level, last_alert_at: new Date().toISOString() }).eq("id", true);
    return jsonResponse({ success: true, message: "Alarm sent.", level });
  } catch (e) {
    if (e instanceof HttpError) return jsonResponse({ success: false, error: e.message }, e.status);
    console.error("[server-usage-alert]", e);
    return jsonResponse({ success: false, error: "Something went wrong." }, 500);
  }
});
