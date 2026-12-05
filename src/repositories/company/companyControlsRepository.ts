// Company Controls (platform owner only): read and change every company's FEATURE settings. The database functions refuse anyone who is
// not the platform owner, so this file needs no extra checks. See supabase/migrations/20261201200000_owner_company_controls.sql.

import { supabase } from "../../lib/supabase";

export interface ControlColumn { name: string; type: string; nullable: boolean }
export interface ControlTable {
  table: string;
  columns: ControlColumn[];
  /** The database's own CHECK rules (used to draw a drop-down / min-max for a field). */
  checks: string[];
  values: Record<string, unknown> | null;
}

/** companyId = null means "the standard every NEW company starts with" (the template). */
export async function getCompanySettings(companyId: string | null): Promise<ControlTable[]> {
  const { data, error } = await supabase.rpc("platform_company_settings", { p_company: companyId });
  if (error) throw new Error(error.message);
  return (data as ControlTable[]) ?? [];
}

export async function setCompanySetting(companyId: string | null, table: string, column: string, value: unknown): Promise<void> {
  const { error } = await supabase.rpc("platform_set_company_setting", { p_company: companyId, p_table: table, p_column: column, p_value: value as never });
  if (error) throw new Error(error.message);
}

/** Apply one feature setting to EVERY company at once. Returns how many companies were changed. */
export async function setSettingForAllCompanies(table: string, column: string, value: unknown): Promise<number> {
  const { data, error } = await supabase.rpc("platform_set_setting_all_companies", { p_table: table, p_column: column, p_value: value as never });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

/** The owner locks (or frees) one company's feature settings. A locked company can see them but only the owner can change them. */
export async function setCompanySettingsLock(companyId: string, locked: boolean): Promise<void> {
  const { data, error } = await supabase.from("companies").update({ settings_locked: locked }).eq("id", companyId).select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error("The lock could not be saved.");
}
