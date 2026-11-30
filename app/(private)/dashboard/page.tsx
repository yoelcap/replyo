"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { useAuth } from "@/lib/auth/useAuth";
import { createClient } from "@/lib/supabase-client";
import type { SmartAlert } from "@/lib/types";
import { firstResponse, interpolate, reviewTime, type ReviewRow } from "@/lib/analytics/reviews";
import { buildAlerts, buildDashboardChart, buildDashboardMetrics } from "@/lib/analytics/dashboard";
import { KPICard } from "@/components/app/dashboard/KPICard";
import { PendingReviews } from "@/components/app/dashboard/PendingReviews";
import { RatingChart } from "@/components/app/dashboard/RatingChart";
import { SmartAlerts } from "@/components/app/dashboard/SmartAlerts";
import type { ReviewWithResponse } from "@/components/app/dashboard/ReviewSlideOver";

type TFn = (key: string) => string;

/** Locale-aware relative time using native Intl.RelativeTimeFormat. */
function formatRelativeTime(ts: number, locale: string): string {
  try {
    const diff = Date.now() - ts;
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    if (mins < 60) return rtf.format(-mins, "minute");
    if (hours < 24) return rtf.format(-hours, "hour");
    return rtf.format(-days, "day");
  } catch {
    return "";
  }
}

function mapDbReviewToCard(row: ReviewRow, locale: string): ReviewWithResponse {
  const resp = firstResponse(row);
  const authorName = row.customer_name ?? "—";
  return {
    id: row.id,
    authorName,
    authorInitial: authorName.charAt(0).toUpperCase(),
    rating: Math.min(5, Math.max(1, row.rating)) as 1 | 2 | 3 | 4 | 5,
    text: row.text ?? "",
    language: row.language ?? "es",
    createdAt: row.created_at,
    relativeTime: formatRelativeTime(reviewTime(row), locale),
    status: "pending",
    source: row.source ?? "manual",
    responseText: resp?.text ?? null,
    editedText: resp?.edited_text ?? null,
    responseStatus: resp?.status ?? null,
    modelUsed: resp?.model_used ?? null,
  };
}

// ─── Skeleton components ──────────────────────────────────────────────────────

function KPISkeleton() {
  return (
    <div className="rounded-2xl p-5 flex flex-col gap-3 border bg-paper border-line">
      <div className="h-2.5 w-20 bg-line rounded animate-pulse" />
      <div className="h-9 w-16 bg-line rounded animate-pulse" />
      <div className="h-2.5 w-28 bg-line rounded animate-pulse" />
    </div>
  );
}

function PendingSkeleton() {
  return (
    <div className="bg-paper border border-line rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-line">
        <div className="h-4 w-36 bg-line rounded animate-pulse" />
      </div>
      <ul className="divide-y divide-line">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-start gap-3 px-5 py-3.5">
            <div className="w-8 h-8 rounded-full bg-line animate-pulse shrink-0 mt-0.5" />
            <div className="flex-1 space-y-2 pt-1">
              <div className="h-3 bg-line rounded animate-pulse w-32" />
              <div className="h-3 bg-line rounded animate-pulse w-full" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AlertsSkeleton() {
  return (
    <div className="bg-paper border border-line rounded-2xl p-5">
      <div className="h-4 w-36 bg-line rounded animate-pulse mb-4" />
      <div className="space-y-2.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-10 bg-line rounded-xl animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function ChartSkeleton() {
  return (
    <div className="bg-paper border border-line rounded-2xl p-5">
      <div className="h-4 w-40 bg-line rounded animate-pulse mb-1" />
      <div className="h-3 w-24 bg-line rounded animate-pulse mb-4" />
      <div className="h-[180px] bg-line rounded-xl animate-pulse" />
    </div>
  );
}

function EmptyStateCard({ t }: { t: TFn }) {
  const steps = [
    { n: 1, title: t("app.dashboard.empty_step1"), desc: t("app.dashboard.empty_step1_desc"), href: "/reviews" },
    { n: 2, title: t("app.dashboard.empty_step2"), desc: t("app.dashboard.empty_step2_desc"), href: "/settings/tone" },
    { n: 3, title: t("app.dashboard.empty_step3"), desc: t("app.dashboard.empty_step3_desc"), href: "/settings/integrations" },
  ];
  return (
    <div className="lg:col-span-3 bg-paper border border-line rounded-2xl p-6 sm:p-10" data-testid="dashboard-empty">
      <div className="text-center max-w-xl mx-auto">
        <p className="font-serif text-xl text-forest mb-2">{t("app.dashboard.emptyState")}</p>
        <p className="text-sm text-muted mb-6">{t("app.dashboard.emptyStateDesc")}</p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-3 mb-6">
        {steps.map((s) => (
          <li key={s.n}>
            <Link
              href={s.href}
              className="block h-full rounded-xl border border-line bg-cream/50 p-4 hover:border-forest/40 transition-colors"
            >
              <span className="inline-flex w-6 h-6 items-center justify-center rounded-full bg-forest text-paper text-xs font-semibold mb-2">
                {s.n}
              </span>
              <p className="text-sm font-medium text-ink">{s.title}</p>
              <p className="text-xs text-muted mt-1 leading-relaxed">{s.desc}</p>
            </Link>
          </li>
        ))}
      </ol>
      <div className="text-center">
        <Link href="/reviews" className="btn-primary inline-flex">
          {t("app.dashboard.addFirstReview")}
        </Link>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { t, locale } = useTranslation();
  const { business, loading: authLoading } = useAuth();

  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rawReviews, setRawReviews] = useState<ReviewRow[]>([]);

  // Derived — recompute on locale change without re-fetching
  const hasAnyReviews = rawReviews.length > 0;
  const metrics = useMemo(() => buildDashboardMetrics(rawReviews, t), [rawReviews, t]);
  const chartData = useMemo(() => buildDashboardChart(rawReviews, locale), [rawReviews, locale]);
  const alerts = useMemo<SmartAlert[]>(
    () =>
      buildAlerts(rawReviews).map((a) => ({
        id: a.id,
        type: a.type,
        message: interpolate(t(a.key), a.vars),
      })),
    [rawReviews, t]
  );
  // Newest five pending reviews (rawReviews is ordered by review_date desc).
  const pendingReviews = useMemo(
    () =>
      rawReviews
        .filter((r) => r.status === "pending")
        .slice(0, 5)
        .map((r) => mapDbReviewToCard(r, locale)),
    [rawReviews, locale]
  );

  const loadData = useCallback(async (businessId: string) => {
    setDataLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: queryError } = await supabase
        .from("reviews")
        .select(
          "id, rating, status, created_at, review_date, language, text, customer_name, source, responses(text, edited_text, status, model_used, approved_at)"
        )
        .eq("business_id", businessId)
        .order("review_date", { ascending: false });
      if (queryError) throw queryError;
      setRawReviews((data ?? []) as ReviewRow[]);
    } catch (err) {
      console.error("Dashboard load error:", err);
      setError(err instanceof Error ? err.message : t("app.dashboard.unknownError"));
    } finally {
      setDataLoading(false);
    }
  }, []); // no t/locale dep — only fetches raw data

  useEffect(() => {
    if (!authLoading && business?.id) {
      loadData(business.id);
    } else if (!authLoading && !business) {
      setDataLoading(false);
    }
  }, [authLoading, business?.id, loadData]);

  const isLoading = authLoading || dataLoading;

  const displayAlerts: SmartAlert[] =
    alerts.length > 0
      ? alerts
      : [
          {
            id: "all-good",
            type: "info",
            message: `${t("app.dashboard.allGood")} — ${t("app.dashboard.allGoodDesc")}`,
          },
        ];

  return (
    <div className="max-w-[1200px] mx-auto">
      <div className="mb-6">
        <h1 className="display-serif text-[26px] font-semibold text-forest">
          {t("app.dashboard.title")}
        </h1>
        <p className="text-muted text-sm mt-1">{t("app.dashboard.subtitle")}</p>
      </div>

      {error && !isLoading && (
        <div className="mb-5 flex items-center justify-between gap-4 bg-terra/5 border border-terra/25 rounded-2xl px-5 py-4">
          <p className="text-sm text-terra">{t("app.dashboard.loadError")}</p>
          <button
            onClick={() => business?.id && loadData(business.id)}
            className="flex items-center gap-1.5 text-xs font-medium text-terra border border-terra/40 rounded-lg px-3 py-1.5 hover:bg-terra hover:text-paper transition-all shrink-0"
          >
            <RefreshCw size={13} />
            {t("app.dashboard.retryLoad")}
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {isLoading ? (
          <>
            <KPISkeleton />
            <KPISkeleton />
            <KPISkeleton />
            <KPISkeleton />
          </>
        ) : (
          <>
            <KPICard
              label={t("app.dashboard.kpi_rating")}
              metric={metrics.avgRating}
              changeContextOverride={t("app.dashboard.this_month")}
            />
            <KPICard
              label={t("app.dashboard.kpi_reviews")}
              metric={metrics.totalReviews}
              changeContextOverride={t("app.dashboard.this_month")}
            />
            <KPICard
              label={t("app.dashboard.kpi_pending")}
              metric={metrics.pendingCount}
              highlight
            />
            <KPICard
              label={t("app.dashboard.kpi_response_time")}
              metric={metrics.avgResponseTime}
            />
          </>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        {isLoading ? (
          <>
            <div className="lg:col-span-2 space-y-4">
              <PendingSkeleton />
              <ChartSkeleton />
            </div>
            <AlertsSkeleton />
          </>
        ) : !hasAnyReviews ? (
          <EmptyStateCard t={t} />
        ) : (
          <>
            <div className="lg:col-span-2 space-y-4">
              <PendingReviews reviews={pendingReviews} />
              <RatingChart data={chartData} />
            </div>
            <SmartAlerts alerts={displayAlerts} />
          </>
        )}
      </div>
    </div>
  );
}
