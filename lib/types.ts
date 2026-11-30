// Shared UI types for the private app (dashboard, reviews, insights).
// The DB row shapes live next to the code that queries them; these are the
// shapes the components render.

export interface Review {
  id: string;
  authorName: string;
  authorInitial: string;
  rating: 1 | 2 | 3 | 4 | 5;
  text: string;
  language: "es" | "en" | "nl" | "fr" | "de";
  createdAt: string; // ISO 8601
  relativeTime: string;
  status: "pending" | "responded" | "ignored";
  source: "google" | "facebook" | "tripadvisor" | "thefork" | "manual";
}

/** A KPI tile. `change` is pre-formatted for display (e.g. "+0.2"). */
export interface Metric {
  value: number | string;
  change: string;
  trend: "positive" | "negative" | "neutral";
  changeContext: string;
}

export interface DashboardMetrics {
  avgRating: Metric;
  totalReviews: Metric;
  pendingCount: Metric;
  avgResponseTime: Metric;
}

export interface ChartDataPoint {
  date: string;
  rating: number;
}

export interface SmartAlert {
  id: string;
  type: "info" | "warning" | "success";
  message: string;
}

export type Period = "7d" | "30d" | "90d" | "year";

export interface InsightKPIs {
  avgRating: Metric;
  reviewsReceived: Metric;
  responseRate: Metric;
  avgResponseTime: Metric;
}

export type RatingPoint = ChartDataPoint;

export interface StarBucket {
  label: string;
  count: number;
  color: string;
}

export interface LanguageBucket {
  /** Uppercase display code, e.g. "NL". */
  code: string;
  label: string;
  count: number;
  color: string;
}

/** A 1-2★ review shown in the Insights "critical reviews" list. */
export interface CriticalReview {
  id: string;
  rating: 1 | 2;
  excerpt: string;
  date: string; // ISO 8601
  answered: boolean;
}

export interface InsightsData {
  kpis: InsightKPIs;
  ratingEvolution: RatingPoint[];
  starDistribution: StarBucket[];
  languageShare: LanguageBucket[];
  criticalReviews: CriticalReview[];
}
