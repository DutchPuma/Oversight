import type { HomeSuggestion, PreviewFile, Project } from "@/lib/types";

const STOP = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "file",
  "copy",
  "final",
  "export",
  "exports",
  "new",
  "old",
  "tmp",
  "download",
  "downloads",
  "notes",
  "note",
]);

export function fileKeyFor(file: PreviewFile): string {
  if (file.fileKey) return file.fileKey;
  if (file.localPath) return file.localPath;
  return `name:${file.name}`;
}

export function suggestHome(fileName: string, projects: Project[]): HomeSuggestion | null {
  const fileTokens = tokens(fileName);
  const lowered = fileName.toLowerCase();
  let best: { score: number; suggestion: HomeSuggestion } | null = null;

  for (const project of projects) {
    if (project.source === "catalog" && projects.some((item) => item.source === "scan")) continue;
    const name = project.name.trim();
    if (name.length < 3) continue;
    let score = 0;
    const reasons: string[] = [];
    if (name.length >= 4 && lowered.includes(name.toLowerCase())) {
      score += 4;
      reasons.push(`the file name includes ${name}`);
    }
    const shared = tokens(name).filter((token) => fileTokens.includes(token));
    if (shared.length > 0) {
      score += shared.length * 2;
      reasons.push(`shared words: ${shared.join(", ")}`);
    }
    if (score < 2) continue;
    if (!best || score > best.score) {
      best = {
        score,
        suggestion: {
          projectId: project.id,
          projectName: project.name,
          reason: reasons[0] ?? `looks related to ${project.name}`,
        },
      };
    }
  }

  return best?.suggestion ?? null;
}

export function withSuggestions(files: PreviewFile[], projects: Project[]): PreviewFile[] {
  return files.map((file) => ({
    ...file,
    fileKey: fileKeyFor(file),
    suggestion: file.filedWith ? null : suggestHome(file.name, projects),
  }));
}

export function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3 && !STOP.has(part) && !/^\d+$/.test(part));
}
