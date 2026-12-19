import { tokens } from "@/lib/suggest";
import type { Project } from "@/lib/types";

const SAMPLE_LINKS: Record<string, string[]> = {
  "boss-hem": ["van-god-los", "puma-music", "video-cuts", "character-pipeline"],
  "van-god-los": ["boss-hem", "puma-music", "video-cuts"],
  "puma-music": ["boss-hem", "van-god-los", "video-cuts", "ogv-pitch"],
  "video-cuts": ["boss-hem", "van-god-los", "puma-music", "character-pipeline"],
  "character-pipeline": ["boss-hem", "de-flat", "video-cuts"],
  "de-flat": ["emberfall", "character-pipeline"],
  emberfall: ["de-flat"],
  "ogv-pitch": ["puma-music"],
};

export function relatedProjects(project: Project, projects: Project[]): { project: Project; reason: string }[] {
  const found = new Map<string, { project: Project; reason: string; score: number }>();

  for (const id of SAMPLE_LINKS[project.id] ?? []) {
    const match = projects.find((item) => item.id === id);
    if (match) found.set(match.id, { project: match, reason: "same body of work", score: 8 });
  }

  const mine = new Set(tokens(`${project.name} ${project.purpose} ${project.whyHere} ${project.files.map((file) => file.name).join(" ")}`));
  for (const other of projects) {
    if (other.id === project.id) continue;
    const theirs = tokens(`${other.name} ${other.purpose} ${other.whyHere} ${other.files.map((file) => file.name).join(" ")}`);
    const shared = theirs.filter((token) => mine.has(token) && token.length >= 4);
    const named = project.name.length >= 4 && `${other.purpose} ${other.whyHere} ${other.files.map((file) => file.name).join(" ")}`.toLowerCase().includes(project.name.toLowerCase());
    const reverse = other.name.length >= 4 && `${project.purpose} ${project.whyHere} ${project.files.map((file) => file.name).join(" ")}`.toLowerCase().includes(other.name.toLowerCase());
    const score = shared.length * 2 + (named || reverse ? 4 : 0);
    if (score < 2) continue;
    const reason = named || reverse ? `mentions ${named ? project.name : other.name}` : `shared words: ${shared.slice(0, 3).join(", ")}`;
    const current = found.get(other.id);
    if (!current || score > current.score) found.set(other.id, { project: other, reason, score });
  }

  return [...found.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ project: related, reason }) => ({ project: related, reason }));
}

export function browserPlayable(name: string, kind: Project["files"][number]["kind"]): boolean {
  if (kind === "html") return true;
  return /\.(html?|wav|mp3|ogg|m4a|mp4|webm|png|jpe?g|gif|webp|svg|glb|gltf)$/i.test(name);
}
