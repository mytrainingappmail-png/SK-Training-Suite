// A feature setting (how the software behaves) is set by the platform owner in Company Controls - a company can only see it.
// Wrap the controls of such a setting in <OwnerLocked>: they are shown but cannot be changed, with a small note saying who sets them.
// (The database refuses the change too - see supabase/migrations/20261201300000_lock_feature_settings.sql - this only makes it clear on screen.)

import type { ReactNode } from "react";

export const OWNER_LOCK_NOTE = "Set by the platform owner";

export function OwnerLockBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ${className}`} title="Only the platform owner can change this setting (Company Controls).">
      🔒 {OWNER_LOCK_NOTE}
    </span>
  );
}

/** For a whole locked card: says plainly why nothing can be changed here and where it is changed (so it does not look broken). */
export function OwnerLockHelp({ where }: { where: string }) {
  return (
    <p className="rounded-lg border border-amber-300/40 bg-amber-400/10 px-3 py-2.5 text-xs leading-relaxed text-amber-200">
      🔒 This is locked here, so nothing can be changed on this screen. Only the platform owner can change it: log in as the owner → Admin → <b>Company Controls</b> → choose this company → <b>{where}</b>.
    </p>
  );
}

export default function OwnerLocked({ children, className = "", badge = true }: { children: ReactNode; className?: string; badge?: boolean }) {
  return (
    <fieldset disabled className={`m-0 min-w-0 border-0 p-0 ${className}`}>
      {badge && <div className="mb-2"><OwnerLockBadge /></div>}
      <div className="pointer-events-none opacity-70">{children}</div>
    </fieldset>
  );
}
