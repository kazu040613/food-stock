import { supabase } from "./supabase";
import type { Barcode } from "./types";

/** みんなで育てるバーコード辞書をひく。見つからなければ null */
export type SharedHit = Partial<Barcode> & { name: string; households: number };
export async function lookupShared(code: string): Promise<SharedHit | null> {
  if (!/^[0-9]{8,14}$/.test(code)) return null;
  const { data, error } = await supabase.rpc("barcode_lookup", { p_code: code });
  const r = !error && Array.isArray(data) ? data[0] : null;
  return r ? { ...r, est: r.est ?? null } : null;
}
