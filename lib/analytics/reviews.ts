// Shared helpers for computing analytics from `reviews` rows (+ embedded
// `responses`). Everything here is pure: callers pass `now` so the logic can be
// unit-tested with fixed dates.

export const HOUR_MS = 3600 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export interface ResponseRow {
  approved_at: string | null;
  text?: string | null;
  edited_text?: string | null;
  status?: string | null;
  model_used?: string | null;
}

export interface ReviewRow {
  id: string;
  rating: number;
  status: string;
  created_at: string;
  review_date: string | null;
  language: string | null;
  text: string | null;
  customer_name?: string | null;
  source?: string | null;
  /**
   * `responses.review_id` is UNIQUE, so PostgREST embeds it as a single
   * object (or null), not an array. Accept both shapes.
   */
  responses: ResponseRow | ResponseRow[] | null;
}

export function firstResponse(row: Pick<ReviewRow, "responses">): ResponseRow | null {
  if (Array.isArray(row.responses)) return row.responses[0] ?? null;
  return row.responses ?? null;
}

/** When the customer posted the review (falls back to insert time). */
export function reviewTime(row: Pick<ReviewRow, "review_date" | "created_at">): number {
  return Date.parse(row.review_date ?? row.created_at);
}

/** A review counts as answered once its reply was approved or published. */
export function isAnswered(row: Pick<ReviewRow, "status">): boolean {
  return row.status === "approved" || row.status === "published";
}

/** Hours between the review and the approval of its reply, or null. */
export function responseHours(row: ReviewRow): number | null {
  const approvedAt = firstResponse(row)?.approved_at;
  if (!approvedAt) return null;
  const hours = (Date.parse(approvedAt) - reviewTime(row)) / HOUR_MS;
  return Number.isFinite(hours) && hours >= 0 ? hours : null;
}

export function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function signed(n: number, digits = 1): string {
  const s = n.toFixed(digits);
  return n >= 0 ? `+${s}` : s;
}

export function trendOf(diff: number | null, higherIsBetter = true): "positive" | "negative" | "neutral" {
  if (diff === null || diff === 0) return "neutral";
  return diff > 0 === higherIsBetter ? "positive" : "negative";
}

/** "5.3h" under two days, "3.2d" above. */
export function formatHours(hours: number): string {
  return hours < 48 ? `${hours.toFixed(1)}h` : `${(hours / 24).toFixed(1)}d`;
}

/** Local calendar-day key (YYYY-MM-DD) for bucketing. */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function shortDate(ts: number, locale: string): string {
  return new Date(ts).toLocaleDateString(locale, { day: "numeric", month: "short" });
}

/** Replace {key} placeholders in a translated string. */
export function interpolate(template: string, vars: Record<string, string | number> = {}): string {
  return Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), template);
}
