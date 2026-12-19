import type { Project, Recency } from "@/lib/types";

export function recencyOf(updated: string, now = new Date()): Recency {
  const day = updated.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "older";
  const today = localDay(now);
  if (day === today) return "today";
  const then = Date.parse(`${day}T00:00:00`);
  const start = Date.parse(`${today}T00:00:00`);
  if (!Number.isFinite(then) || then > start) return "older";
  if (start - then <= 6 * 24 * 60 * 60 * 1000) return "week";
  return "older";
}

export function recencyLabel(recency: Recency): string | null {
  if (recency === "today") return "Today";
  if (recency === "week") return "This week";
  return null;
}

export function sortByRecency(projects: Project[]): Project[] {
  const rank = (project: Project) => {
    const recency = recencyOf(project.updated);
    const recencyRank = recency === "today" ? 0 : recency === "week" ? 1 : 2;
    const offlineRank = project.availability === "offline" ? 1 : 0;
    return recencyRank * 2 + offlineRank;
  };
  return [...projects].sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return b.updated.localeCompare(a.updated) || a.name.localeCompare(b.name);
  });
}

export function freshCounts(projects: Project[]): { today: number; week: number } {
  let today = 0;
  let week = 0;
  for (const project of projects) {
    const recency = recencyOf(project.updated);
    if (recency === "today") today += 1;
    else if (recency === "week") week += 1;
  }
  return { today, week };
}

function localDay(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
