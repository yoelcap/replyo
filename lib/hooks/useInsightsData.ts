"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase-client";
import { useAuth } from "@/lib/auth/useAuth";
import type { InsightsData, Period } from "@/lib/types";
import type { ReviewRow } from "@/lib/analytics/reviews";
import { buildInsights, periodRange } from "@/lib/analytics/insights";

const COLUMNS = "id, rating, status, created_at, review_date, language, text, responses(approved_at)";

export interface InsightsState {
  data: InsightsData | null;
  loading: boolean;
  error: string | null;
  /** Reviews in the selected period. */
  periodReviews: number;
  /** All reviews of the business, any date. 0 means a brand-new account. */
  totalReviews: number;
  retry: () => void;
}

interface Raw {
  current: ReviewRow[];
  previous: ReviewRow[];
  total: number;
}

export function useInsightsData(period: Period, locale: string): InsightsState {
  const { business, loading: authLoading } = useAuth();
  const [supabase] = useState(() => createClient());
  const [raw, setRaw] = useState<Raw | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!business?.id) return;
    setLoading(true);
    setError(null);
    try {
      const { start, prevStart } = periodRange(period);
      const startIso = new Date(start).toISOString();
      const [current, previous, total] = await Promise.all([
        supabase
          .from("reviews")
          .select(COLUMNS)
          .eq("business_id", business.id)
          .gte("review_date", startIso)
          .order("review_date", { ascending: true }),
        supabase
          .from("reviews")
          .select(COLUMNS)
          .eq("business_id", business.id)
          .gte("review_date", new Date(prevStart).toISOString())
          .lt("review_date", startIso),
        supabase
          .from("reviews")
          .select("id", { count: "exact", head: true })
          .eq("business_id", business.id),
      ]);
      if (current.error) throw current.error;
      if (previous.error) throw previous.error;
      if (total.error) throw total.error;
      setRaw({
        current: (current.data ?? []) as ReviewRow[],
        previous: (previous.data ?? []) as ReviewRow[],
        total: total.count ?? 0,
      });
    } catch (err) {
      console.error("[useInsightsData] error:", err);
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [business?.id, period, supabase]);

  useEffect(() => {
    if (authLoading) return;
    if (!business?.id) {
      setRaw(null);
      setLoading(false);
      return;
    }
    load();
  }, [authLoading, business?.id, load]);

  // Recompute labels on locale change without re-fetching.
  const data = useMemo(
    () => (raw ? buildInsights(raw.current, raw.previous, period, locale) : null),
    [raw, period, locale]
  );

  return {
    data,
    loading: authLoading || loading,
    error,
    periodReviews: raw?.current.length ?? 0,
    totalReviews: raw?.total ?? 0,
    retry: load,
  };
}
