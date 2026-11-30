import { describe, expect, it } from "vitest";
import { buildAlerts, buildDashboardChart, buildDashboardMetrics } from "@/lib/analytics/dashboard";
import {
  buildCriticalReviews,
  buildInsightKPIs,
  buildLanguageShare,
  buildRatingEvolution,
  buildStarDistribution,
} from "@/lib/analytics/insights";
import { firstResponse, formatHours, type ReviewRow } from "@/lib/analytics/reviews";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const H = 3600 * 1000;
const D = 24 * H;
const t = (key: string) => key;

let seq = 0;
function review(daysAgo: number, rating: number, extra: Partial<ReviewRow> = {}): ReviewRow {
  const date = new Date(NOW - daysAgo * D).toISOString();
  return {
    id: `r${++seq}`,
    rating,
    status: "pending",
    created_at: date,
    review_date: date,
    language: "es",
    text: "texto",
    responses: null,
    ...extra,
  };
}

function answered(daysAgo: number, rating: number, hoursToReply: number): ReviewRow {
  const ts = NOW - daysAgo * D;
  return review(daysAgo, rating, {
    status: "approved",
    responses: { approved_at: new Date(ts + hoursToReply * H).toISOString() },
  });
}

describe("firstResponse", () => {
  it("accepts the object shape PostgREST returns for one-to-one embeds", () => {
    expect(firstResponse({ responses: { approved_at: "x" } })?.approved_at).toBe("x");
  });
  it("accepts the array shape", () => {
    expect(firstResponse({ responses: [{ approved_at: "y" }] })?.approved_at).toBe("y");
  });
  it("returns null when there is no response", () => {
    expect(firstResponse({ responses: null })).toBeNull();
    expect(firstResponse({ responses: [] })).toBeNull();
  });
});

describe("formatHours", () => {
  it("uses hours under two days and days above", () => {
    expect(formatHours(5.25)).toBe("5.3h");
    expect(formatHours(72)).toBe("3.0d");
  });
});

describe("buildAlerts", () => {
  const ids = (rows: ReviewRow[]) => buildAlerts(rows, NOW).map((a) => a.id);

  it("returns nothing for an account without reviews", () => {
    expect(buildAlerts([], NOW)).toEqual([]);
  });

  it("flags a 1-2★ review pending for more than 48 h as overdue", () => {
    const alerts = buildAlerts([review(3, 1)], NOW);
    expect(alerts[0]).toMatchObject({ id: "critical-overdue", type: "warning", vars: { count: 1 } });
    expect(alerts[0].key).toBe("app.dashboard.alertOverdueOne");
  });

  it("uses the plural key for several overdue reviews", () => {
    const alerts = buildAlerts([review(3, 1), review(4, 2)], NOW);
    expect(alerts[0].key).toBe("app.dashboard.alertOverdueMany");
    expect(alerts[0].vars).toEqual({ count: 2 });
  });

  it("separates new (< 48 h) critical reviews from overdue ones", () => {
    expect(ids([review(1, 2)])).toEqual(["critical-new"]);
    expect(ids([review(1, 2), review(3, 1)])).toEqual(["critical-overdue", "critical-new"]);
  });

  it("ignores critical reviews that were already answered or rejected", () => {
    expect(ids([answered(3, 1, 2), review(3, 2, { status: "rejected" })])).toEqual([]);
  });

  it("does not flag 3★ reviews as critical", () => {
    expect(ids([review(3, 3)])).toEqual([]);
  });

  it("raises a warning when the weekly average drops by 0.5 or more", () => {
    const rows = [review(1, 3), review(2, 4), review(8, 5), review(9, 5)].map((r) => ({ ...r, status: "approved" }));
    const alert = buildAlerts(rows, NOW).find((a) => a.id === "weekly-rating");
    expect(alert).toMatchObject({ type: "warning", key: "app.dashboard.alertWeekDown" });
    expect(alert?.vars).toEqual({ diff: "1.5", current: "3.5", previous: "5.0" });
  });

  it("raises a success alert when the weekly average rises", () => {
    const rows = [review(1, 5), review(2, 5), review(8, 3), review(9, 4)].map((r) => ({ ...r, status: "approved" }));
    expect(buildAlerts(rows, NOW).find((a) => a.id === "weekly-rating")?.type).toBe("success");
  });

  it("needs at least two reviews in each week to compare", () => {
    const rows = [review(1, 1), review(8, 5), review(9, 5)].map((r) => ({ ...r, status: "approved" }));
    expect(ids(rows)).not.toContain("weekly-rating");
  });

  it("ignores weekly changes smaller than 0.5", () => {
    // 4.7 vs 5.0
    const rows = [review(1, 4), review(2, 5), review(3, 5), review(8, 5), review(9, 5)].map((r) => ({ ...r, status: "approved" }));
    expect(ids(rows)).not.toContain("weekly-rating");
  });

  it("flags reviews pending for more than 7 days", () => {
    const alerts = buildAlerts([review(8, 5), review(10, 4), review(6, 5)], NOW);
    expect(alerts).toEqual([
      { id: "stale-pending", type: "info", key: "app.dashboard.alertStaleMany", vars: { count: 2, days: 7 } },
    ]);
  });
});

describe("buildDashboardMetrics", () => {
  it("shows placeholders for an empty account", () => {
    const m = buildDashboardMetrics([], t, NOW);
    expect(m.avgRating.value).toBe("—");
    expect(m.totalReviews.value).toBe(0);
    expect(m.pendingCount.value).toBe(0);
    expect(m.avgResponseTime.value).toBe("—");
  });

  it("computes the all-time average and the 30-day trend", () => {
    const m = buildDashboardMetrics([review(5, 5), review(10, 4), review(40, 3), review(45, 3)], t, NOW);
    expect(m.avgRating.value).toBe("3.8");
    expect(m.avgRating.change).toBe("+1.5");
    expect(m.avgRating.trend).toBe("positive");
  });

  it("counts pending reviews and the urgent 1-2★ ones", () => {
    const m = buildDashboardMetrics([review(1, 1), review(1, 5), answered(2, 2, 1)], t, NOW);
    expect(m.pendingCount.value).toBe(2);
    expect(m.pendingCount.change).toBe("1 app.dashboard.urgentOne");
    expect(m.pendingCount.trend).toBe("negative");
  });

  it("averages response time over replies approved in the last 30 days", () => {
    const m = buildDashboardMetrics([answered(2, 5, 4), answered(5, 4, 8), answered(60, 5, 100)], t, NOW);
    expect(m.avgResponseTime.value).toBe("6.0h");
  });
});

describe("buildDashboardChart", () => {
  it("averages ratings per day over the last 30 days only", () => {
    const rows = [review(1, 5), review(1.01, 3), review(3, 4), review(31, 1)];
    const chart = buildDashboardChart(rows, "en", NOW);
    expect(chart.map((p) => p.rating)).toEqual([4, 4]);
  });
});

describe("Insights", () => {
  it("compares the period with the previous one", () => {
    const current = [answered(1, 5, 2), answered(2, 4, 4), review(3, 3)];
    const previous = [answered(10, 3, 10), review(11, 3)];
    const k = buildInsightKPIs(current, previous);
    expect(k.avgRating).toMatchObject({ value: "4.0", change: "+1.0", trend: "positive" });
    expect(k.reviewsReceived).toMatchObject({ value: 3, change: "+1", trend: "positive" });
    expect(k.responseRate).toMatchObject({ value: "67%", change: "+17 pp", trend: "positive" });
    // 3h now vs 10h before: faster is better.
    expect(k.avgResponseTime).toMatchObject({ value: "3.0h", change: "−7.0h", trend: "positive" });
  });

  it("shows dashes when there is nothing to compare", () => {
    const k = buildInsightKPIs([], []);
    expect(k.avgRating.value).toBe("—");
    expect(k.responseRate.value).toBe("—");
    expect(k.reviewsReceived.change).toBe("+0");
  });

  it("buckets the yearly evolution by month", () => {
    const rows = [review(1, 5), review(2, 3), review(70, 2)];
    const points = buildRatingEvolution(rows, "year", "en");
    expect(points).toHaveLength(2);
    expect(points[1].rating).toBe(4);
  });

  it("counts stars 5→1 and languages by share", () => {
    const rows = [review(1, 5), review(1, 5, { language: "nl" }), review(1, 1, { language: "nl" })];
    expect(buildStarDistribution(rows).map((b) => b.count)).toEqual([2, 0, 0, 0, 1]);
    expect(buildLanguageShare(rows).map((b) => [b.code, b.count])).toEqual([["NL", 2], ["ES", 1]]);
  });

  it("lists critical reviews newest first, with answered state and excerpt", () => {
    const long = "x".repeat(200);
    const rows = [review(5, 1), answered(2, 2, 3), review(1, 4), review(3, 1, { text: long })];
    const list = buildCriticalReviews(rows);
    expect(list.map((r) => r.rating)).toEqual([2, 1, 1]);
    expect(list[0].answered).toBe(true);
    expect(list[1].excerpt.endsWith("…")).toBe(true);
    expect(list[1].excerpt.length).toBe(141);
  });
});
