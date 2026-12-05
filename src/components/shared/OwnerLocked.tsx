// Who may change a feature setting: a company changes its own day-to-day settings. Two things stay with the platform owner:
//   * the few settings that cost the platform (shown with <OwnerLockBadge/>), and
//   * everything, for a company the owner has LOCKED in Company Controls (then <SettingsLockNotice/> says so on the settings screen).
// The database enforces both - see supabase/migrations/20261205100000_company_basic_controls.sql.

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";

export function OwnerLockBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ${className}`} title="Only the platform owner can change this setting (Company Controls).">
      🔒 Set by the platform owner
    </span>
  );
}

/** Shown on a settings screen only when the owner has locked this company's settings. */
export function SettingsLockNotice({ companyId, client }: { companyId?: string | null; client?: SupabaseClient }) {
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!companyId) return;
    let off = false;
    void (client ?? supabase).rpc("company_settings_locked", { p_company: companyId }).then(({ data }) => { if (!off) setLocked(data === true); });
    return () => { off = true; };
  }, [companyId, client]);
  if (!locked) return null;
  return (
    <p className="rounded-lg border border-amber-300 bg-amber-100 px-3 py-2.5 text-xs font-medium leading-relaxed text-amber-900">
      🔒 The platform owner has locked your company's feature settings. You can see them here, but a change will not be saved. (Names, logos, wording and colours can still be changed.)
    </p>
  );
}
