import { describe, it, expect } from "vitest";
import { coverageSummary, filterCoverage, formatDuration, sortJobs } from "./acquisition-jobs";

describe("formatDuration", () => {
  it("returns '-' when startedAt is null", () => {
    expect(formatDuration(null, null)).toBe("-");
  });

  it("returns '-' when startedAt is undefined", () => {
    expect(formatDuration(undefined, undefined)).toBe("-");
  });

  it("formats seconds correctly for short durations", () => {
    const start = "2026-03-26T10:00:00Z";
    const end = "2026-03-26T10:00:30Z";
    expect(formatDuration(start, end)).toBe("30s");
  });

  it("formats minutes and seconds correctly", () => {
    const start = "2026-03-26T10:00:00Z";
    const end = "2026-03-26T10:05:30Z";
    expect(formatDuration(start, end)).toBe("5m 30s");
  });

  it("formats exact minutes correctly", () => {
    const start = "2026-03-26T10:00:00Z";
    const end = "2026-03-26T10:03:00Z";
    expect(formatDuration(start, end)).toBe("3m 0s");
  });

  it("formats zero seconds correctly", () => {
    const start = "2026-03-26T10:00:00Z";
    const end = "2026-03-26T10:00:00Z";
    expect(formatDuration(start, end)).toBe("0s");
  });

  it("uses current time when completedAt is null", () => {
    const fiveSecondsAgo = new Date(Date.now() - 5000).toISOString();
    const result = formatDuration(fiveSecondsAgo, null);
    // Should be roughly 5 seconds (allowing 1s tolerance)
    expect(result).toMatch(/^[4-6]s$/);
  });
});

describe("coverageSummary", () => {
  it("returns zeros for empty coverage", () => {
    expect(coverageSummary([])).toEqual({
      scraped: 0,
      total: 0,
      percent: 0,
    });
  });

  it("counts scraped languages correctly", () => {
    const coverage = [
      { wordCount: 100 },
      { wordCount: 0 },
      { wordCount: 50 },
    ];
    expect(coverageSummary(coverage)).toEqual({
      scraped: 2,
      total: 3,
      percent: 67,
    });
  });

  it("returns 100% when all languages are scraped", () => {
    const coverage = [
      { wordCount: 100 },
      { wordCount: 200 },
    ];
    expect(coverageSummary(coverage)).toEqual({
      scraped: 2,
      total: 2,
      percent: 100,
    });
  });

  it("returns 0% when no languages are scraped", () => {
    const coverage = [
      { wordCount: 0 },
      { wordCount: 0 },
    ];
    expect(coverageSummary(coverage)).toEqual({
      scraped: 0,
      total: 2,
      percent: 0,
    });
  });
});

describe("filterCoverage", () => {
  const coverage = [
    { wordCount: 100, languageName: "English" },
    { wordCount: 0, languageName: "Chinese" },
    { wordCount: 50, languageName: "Spanish" },
  ];

  it("returns all items with 'all' filter", () => {
    expect(filterCoverage(coverage, "all")).toHaveLength(3);
  });

  it("returns only scraped items with 'scraped' filter", () => {
    const result = filterCoverage(coverage, "scraped");
    expect(result).toHaveLength(2);
    expect(result.every((c) => c.wordCount > 0)).toBe(true);
  });

  it("returns only unscraped items with 'unscraped' filter", () => {
    const result = filterCoverage(coverage, "unscraped");
    expect(result).toHaveLength(1);
    expect(result[0].languageName).toBe("Chinese");
  });
});

describe("sortJobs", () => {
  const jobs = [
    { status: "running" },
    { status: "pending" },
    { status: "completed" },
    { status: "completed" },
    { status: "failed" },
  ];

  it("categorizes active jobs (running + pending)", () => {
    expect(sortJobs(jobs).active).toHaveLength(2);
  });

  it("categorizes completed jobs", () => {
    expect(sortJobs(jobs).completed).toHaveLength(2);
  });

  it("categorizes failed jobs", () => {
    expect(sortJobs(jobs).failed).toHaveLength(1);
  });

  it("handles empty job list", () => {
    const result = sortJobs([]);
    expect(result.active).toHaveLength(0);
    expect(result.completed).toHaveLength(0);
    expect(result.failed).toHaveLength(0);
  });
});
