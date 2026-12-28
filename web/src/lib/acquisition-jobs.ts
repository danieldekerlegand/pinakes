import type { ScrapingJob } from "@contracts/types";

export function formatDuration(startedAt: string | null | undefined, completedAt: string | null | undefined): string {
  if (!startedAt) return "-";
  const seconds = Math.round(((completedAt ? new Date(completedAt).getTime() : Date.now()) - new Date(startedAt).getTime()) / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function coverageSummary(coverage: { wordCount: number }[]) {
  const scraped = coverage.filter(({ wordCount }) => wordCount > 0).length;
  const total = coverage.length;
  return { scraped, total, percent: total > 0 ? Math.round((scraped / total) * 100) : 0 };
}

export function filterCoverage<T extends { wordCount: number }>(coverage: T[], filter: "all" | "scraped" | "unscraped"): T[] {
  if (filter === "all") return coverage;
  return coverage.filter(({ wordCount }) => wordCount > 0 === (filter === "scraped"));
}

export function sortJobs<T extends Pick<ScrapingJob, "status">>(jobs: T[]) {
  return {
    active: jobs.filter(({ status }) => status === "running" || status === "pending"),
    completed: jobs.filter(({ status }) => status === "completed"),
    failed: jobs.filter(({ status }) => status === "failed"),
  };
}
