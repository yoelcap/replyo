import type { ChartDataPoint, DashboardMetrics, Metric } from "@/lib/types";
import {
  DAY_MS,
  HOUR_MS,
  avg,
  dayKey,
  firstResponse,
  formatHours,
  reviewTime,
  responseHours,
  shortDate,
  signed,
  trendOf,
  type ReviewRow,
} from "./reviews";

type TFn = (key: string) => string;

export function buildDashboardMetrics(reviews: ReviewRow[], t: TFn, now = Date.now()): DashboardMetrics {
  // ── Average rating: all time, change = last 30 days vs the 30 before ──────
  const overall = avg(reviews.map((r) => r.rating));
  const age = (r: ReviewRow) => now - reviewTime(r);
  const last30 = reviews.filter((r) => age(r) < 30 * DAY_MS);
  const prev30 = reviews.filter((r) => age(r) >= 30 * DAY_MS && age(r) < 60 * DAY_MS);
  const a30 = avg(last30.map((r) => r.rating));
  const p30 = avg(prev30.map((r) => r.rating));
  const ratingDiff = a30 !== null && p30 !== null ? a30 - p30 : null;

  const avgRating: Metric = {
    value: overall !== null ? overall.toFixed(1) : "—",
    change: ratingDiff !== null ? signed(ratingDiff) : t("app.dashboard.noData"),
    trend: trendOf(ratingDiff === null ? null : Number(ratingDiff.toFixed(1))),
    changeContext: "",
  };

  // ── Total reviews, change = this calendar month vs the previous one ───────
  const d = new Date(now);
  const thisMonth = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const lastMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const thisMonthCount = reviews.filter((r) => reviewTime(r) >= thisMonth).length;
  const lastMonthCount = reviews.filter((r) => {
    const ts = reviewTime(r);
    return ts >= lastMonth && ts < thisMonth;
  }).length;
  const countDiff = thisMonthCount - lastMonthCount;

  const totalReviews: Metric = {
    value: reviews.length,
    change: signed(countDiff, 0),
    trend: trendOf(countDiff),
    changeContext: "",
  };

  // ── Pending, highlighting the 1-2★ ones ───────────────────────────────────
  const pending = reviews.filter((r) => r.status === "pending");
  const urgent = pending.filter((r) => r.rating <= 2).length;
  const pendingCount: Metric = {
    value: pending.length,
    change:
      urgent === 0
        ? t("app.dashboard.upToDate")
        : `${urgent} ${urgent === 1 ? t("app.dashboard.urgentOne") : t("app.dashboard.urgentMany")}`,
    trend: urgent > 0 ? "negative" : "neutral",
    changeContext: "",
  };

  // ── Response time of replies approved in the last 30 days ─────────────────
  const hours = reviews
    .filter((r) => {
      const approvedAt = firstResponse(r)?.approved_at;
      return approvedAt && now - Date.parse(approvedAt) < 30 * DAY_MS;
    })
    .map(responseHours)
    .filter((h): h is number => h !== null);
  const avgHours = avg(hours);

  const avgResponseTime: Metric = {
    value: avgHours !== null ? formatHours(avgHours) : "—",
    change: avgHours !== null ? "" : t("app.dashboard.noData"),
    trend: "neutral",
    changeContext: "",
  };

  return { avgRating, totalReviews, pendingCount, avgResponseTime };
}

/** Daily average rating over the last 30 days (days without reviews omitted). */
export function buildDashboardChart(reviews: ReviewRow[], locale: string, now = Date.now()): ChartDataPoint[] {
  const days = new Map<string, { ts: number; ratings: number[] }>();
  for (const r of reviews) {
    const ts = reviewTime(r);
    if (now - ts >= 30 * DAY_MS || ts > now) continue;
    const key = dayKey(ts);
    const bucket = days.get(key) ?? { ts, ratings: [] };
    bucket.ratings.push(r.rating);
    days.set(key, bucket);
  }
  return Array.from(days.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, { ts, ratings }]) => ({
      date: shortDate(ts, locale),
      rating: Math.round((avg(ratings) as number) * 10) / 10,
    }));
}

/** An alert before translation: the page turns `key` + `vars` into text. */
export interface AlertSignal {
  id: string;
  type: "info" | "warning" | "success";
  key: string;
  vars?: Record<string, string | number>;
}

export const ALERT_RULES = {
  /** A pending 1-2★ review becomes overdue after this many hours. */
  overdueHours: 48,
  /** Pending reviews older than this many days are flagged as stale. */
  staleDays: 7,
  /** Minimum change in weekly average rating that raises an alert. */
  weeklyDelta: 0.5,
  /** Each week needs at least this many reviews for the comparison. */
  weeklyMinReviews: 2,
} as const;

/**
 * Rule-based alerts. Each rule is simple and explainable:
 * 1. 1-2★ reviews still pending after 48 h (urgent).
 * 2. 1-2★ reviews received in the last 48 h and still pending.
 * 3. Average rating of the last 7 days vs the 7 days before moved ≥ 0.5.
 * 4. Any review pending for more than 7 days.
 */
export function buildAlerts(reviews: ReviewRow[], now = Date.now()): AlertSignal[] {
  const alerts: AlertSignal[] = [];
  const age = (r: ReviewRow) => now - reviewTime(r);
  const pending = reviews.filter((r) => r.status === "pending");
  const critical = pending.filter((r) => r.rating <= 2);

  const overdue = critical.filter((r) => age(r) > ALERT_RULES.overdueHours * HOUR_MS).length;
  if (overdue > 0) {
    alerts.push({
      id: "critical-overdue",
      type: "warning",
      key: overdue === 1 ? "app.dashboard.alertOverdueOne" : "app.dashboard.alertOverdueMany",
      vars: { count: overdue },
    });
  }

  const fresh = critical.filter((r) => age(r) <= ALERT_RULES.overdueHours * HOUR_MS).length;
  if (fresh > 0) {
    alerts.push({
      id: "critical-new",
      type: "warning",
      key: fresh === 1 ? "app.dashboard.alertCriticalOne" : "app.dashboard.alertCriticalMany",
      vars: { count: fresh },
    });
  }

  const thisWeek = reviews.filter((r) => age(r) >= 0 && age(r) < 7 * DAY_MS).map((r) => r.rating);
  const lastWeek = reviews.filter((r) => age(r) >= 7 * DAY_MS && age(r) < 14 * DAY_MS).map((r) => r.rating);
  if (thisWeek.length >= ALERT_RULES.weeklyMinReviews && lastWeek.length >= ALERT_RULES.weeklyMinReviews) {
    const current = avg(thisWeek) as number;
    const previous = avg(lastWeek) as number;
    const diff = Math.round((current - previous) * 10) / 10;
    if (Math.abs(diff) >= ALERT_RULES.weeklyDelta) {
      alerts.push({
        id: "weekly-rating",
        type: diff > 0 ? "success" : "warning",
        key: diff > 0 ? "app.dashboard.alertWeekUp" : "app.dashboard.alertWeekDown",
        vars: { diff: Math.abs(diff).toFixed(1), current: current.toFixed(1), previous: previous.toFixed(1) },
      });
    }
  }

  const stale = pending.filter((r) => age(r) > ALERT_RULES.staleDays * DAY_MS).length;
  if (stale > 0) {
    alerts.push({
      id: "stale-pending",
      type: "info",
      key: stale === 1 ? "app.dashboard.alertStaleOne" : "app.dashboard.alertStaleMany",
      vars: { count: stale, days: ALERT_RULES.staleDays },
    });
  }

  return alerts;
}
