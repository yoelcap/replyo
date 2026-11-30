import type {
  CriticalReview,
  InsightKPIs,
  InsightsData,
  LanguageBucket,
  Metric,
  Period,
  RatingPoint,
  StarBucket,
} from "@/lib/types";
import {
  DAY_MS,
  avg,
  dayKey,
  formatHours,
  isAnswered,
  responseHours,
  reviewTime,
  shortDate,
  signed,
  trendOf,
  type ReviewRow,
} from "./reviews";

// Hex values from tailwind.config.ts (recharts needs raw colours).
const C = {
  forest: "#1f3a2e",
  forestLight: "#2d5544",
  terra: "#c4663d",
  terraLight: "#d97e54",
  gold: "#c9a961",
  muted: "#6b6660",
} as const;

const STAR_COLORS: Record<number, string> = {
  5: C.forest,
  4: C.forestLight,
  3: C.gold,
  2: C.terraLight,
  1: C.terra,
};

const LANG_COLORS = [C.forest, C.forestLight, C.terra, C.gold, C.muted];

export function periodDays(period: Period): number {
  return period === "7d" ? 7 : period === "30d" ? 30 : period === "90d" ? 90 : 365;
}

/** Start of the current period and of the previous one (same length). */
export function periodRange(period: Period, now = Date.now()): { start: number; prevStart: number } {
  const days = periodDays(period) * DAY_MS;
  return { start: now - days, prevStart: now - 2 * days };
}

function responseRate(reviews: ReviewRow[]): number | null {
  if (reviews.length === 0) return null;
  return (reviews.filter(isAnswered).length / reviews.length) * 100;
}

function avgResponseHours(reviews: ReviewRow[]): number | null {
  return avg(reviews.map(responseHours).filter((h): h is number => h !== null));
}

export function buildInsightKPIs(current: ReviewRow[], previous: ReviewRow[]): InsightKPIs {
  const rating = avg(current.map((r) => r.rating));
  const prevRating = avg(previous.map((r) => r.rating));
  const ratingDiff = rating !== null && prevRating !== null ? rating - prevRating : null;

  const countDiff = current.length - previous.length;

  const rate = responseRate(current);
  const prevRate = responseRate(previous);
  const rateDiff = rate !== null && prevRate !== null ? rate - prevRate : null;

  const hours = avgResponseHours(current);
  const prevHours = avgResponseHours(previous);
  const hoursDiff = hours !== null && prevHours !== null ? hours - prevHours : null;

  const metric = (value: Metric["value"], change: string, trend: Metric["trend"]): Metric => ({
    value,
    change,
    trend,
    changeContext: "",
  });

  return {
    avgRating: metric(
      rating !== null ? rating.toFixed(1) : "—",
      ratingDiff !== null ? signed(ratingDiff) : "—",
      trendOf(ratingDiff === null ? null : Number(ratingDiff.toFixed(1)))
    ),
    reviewsReceived: metric(current.length, signed(countDiff, 0), trendOf(countDiff)),
    responseRate: metric(
      rate !== null ? `${Math.round(rate)}%` : "—",
      rateDiff !== null ? `${signed(Math.round(rateDiff), 0)} pp` : "—",
      trendOf(rateDiff === null ? null : Math.round(rateDiff))
    ),
    avgResponseTime: metric(
      hours !== null ? formatHours(hours) : "—",
      hoursDiff !== null ? (hoursDiff >= 0 ? "+" : "−") + formatHours(Math.abs(hoursDiff)) : "—",
      // Faster replies are better.
      trendOf(hoursDiff === null ? null : Number(hoursDiff.toFixed(1)), false)
    ),
  };
}

/** Monday 00:00 (local) of the week containing `ts`. */
function weekStart(ts: number): number {
  const d = new Date(ts);
  const offset = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset).getTime();
}

/** Average rating per day (7d/30d), per week (90d) or per month (year). */
export function buildRatingEvolution(reviews: ReviewRow[], period: Period, locale: string): RatingPoint[] {
  const buckets = new Map<string, { ts: number; ratings: number[] }>();
  for (const r of reviews) {
    const ts = reviewTime(r);
    let key: string;
    let bucketTs: number;
    if (period === "year") {
      const d = new Date(ts);
      bucketTs = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
      key = dayKey(bucketTs);
    } else if (period === "90d") {
      bucketTs = weekStart(ts);
      key = dayKey(bucketTs);
    } else {
      bucketTs = ts;
      key = dayKey(ts);
    }
    const bucket = buckets.get(key) ?? { ts: bucketTs, ratings: [] };
    bucket.ratings.push(r.rating);
    buckets.set(key, bucket);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, { ts, ratings }]) => ({
      date:
        period === "year"
          ? new Date(ts).toLocaleDateString(locale, { month: "short", year: "2-digit" })
          : shortDate(ts, locale),
      rating: Math.round((avg(ratings) as number) * 10) / 10,
    }));
}

export function buildStarDistribution(reviews: ReviewRow[]): StarBucket[] {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of reviews) {
    if (r.rating >= 1 && r.rating <= 5) counts[r.rating]++;
  }
  return [5, 4, 3, 2, 1].map((s) => ({ label: `${s} ★`, count: counts[s], color: STAR_COLORS[s] }));
}

export function buildLanguageShare(reviews: ReviewRow[]): LanguageBucket[] {
  const counts = new Map<string, number>();
  for (const r of reviews) {
    const code = (r.language ?? "es").toUpperCase();
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([code, count], i) => ({ code, label: code, count, color: LANG_COLORS[i % LANG_COLORS.length] }));
}

/** The most recent 1-2★ reviews in the period, newest first. */
export function buildCriticalReviews(reviews: ReviewRow[], limit = 5): CriticalReview[] {
  return reviews
    .filter((r) => r.rating <= 2)
    .sort((a, b) => reviewTime(b) - reviewTime(a))
    .slice(0, limit)
    .map((r) => {
      const text = r.text ?? "";
      return {
        id: r.id,
        rating: r.rating as 1 | 2,
        excerpt: text.length > 140 ? `${text.slice(0, 140).trimEnd()}…` : text,
        date: new Date(reviewTime(r)).toISOString(),
        answered: isAnswered(r),
      };
    });
}

/** `current` and `previous` must already be filtered to their periods. */
export function buildInsights(
  current: ReviewRow[],
  previous: ReviewRow[],
  period: Period,
  locale: string
): InsightsData {
  return {
    kpis: buildInsightKPIs(current, previous),
    ratingEvolution: buildRatingEvolution(current, period, locale),
    starDistribution: buildStarDistribution(current),
    languageShare: buildLanguageShare(current),
    criticalReviews: buildCriticalReviews(current),
  };
}
