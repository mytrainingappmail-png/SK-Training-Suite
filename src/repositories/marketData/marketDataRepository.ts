import { supabase } from "../../lib/supabase";
import type { MarketDataEntry, MarketDataEntryForm } from "../../types/marketData";

// Market data has ONE master copy, owned by the platform owner. The database only lets a company read the owner's rows (and only the
// owner write), so this needs no company filter: every company sees the owner's current data, live.
export async function getAllEntries(): Promise<MarketDataEntry[]> {
  const { data, error } = await supabase
    .from("market_data_entries")
    .select("*")
    .order("city_name", { ascending: true })
    .order("year", { ascending: true })
    .order("quarter", { ascending: true });

  if (error) {
    console.error("[marketDataRepository] getAllEntries:", error);
    throw new Error(error.message);
  }

  return data ?? [];
}

export async function upsertEntry(
  companyId: string,
  createdBy: string | null,
  createdByName: string,
  form: MarketDataEntryForm
): Promise<MarketDataEntry> {
  const { data, error } = await supabase
    .from("market_data_entries")
    .upsert(
      { ...form, company_id: companyId, created_by: createdBy, created_by_name: createdByName, updated_at: new Date().toISOString() },
      { onConflict: "company_id,city_name,year,quarter" }
    )
    .select()
    .single();

  if (error) {
    console.error("[marketDataRepository] upsertEntry:", error);
    throw new Error(error.message);
  }

  return data;
}

export async function deleteEntry(id: string): Promise<void> {
  const { error } = await supabase.from("market_data_entries").delete().eq("id", id);

  if (error) {
    console.error("[marketDataRepository] deleteEntry:", error);
    throw new Error(error.message);
  }
}

/** The data-source note under the dashboard: the owner's own note, the same for every company. */
export async function getMasterSourceNote(): Promise<string | null> {
  const { data, error } = await supabase.rpc("market_master_source_note");
  if (error) {
    console.error("[marketDataRepository] getMasterSourceNote:", error);
    return null;
  }
  return (data as string | null) ?? null;
}
