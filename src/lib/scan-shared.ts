import type { PreviewFile, ProjectKind } from "@/lib/types";

export function kindFromName(name: string, isDir: boolean): PreviewFile["kind"] {
  const lower = name.toLowerCase();
  if (isDir) return "other";
  if (/\.(html?|xhtml)$/.test(lower)) return "html";
  if (/\.(wav|mp3|aiff?|flac|m4a|ogg)$/.test(lower)) return "audio";
  if (/\.(mp4|mov|webm|mkv)$/.test(lower)) return "video";
  if (/\.(png|jpe?g|gif|webp|svg)$/.test(lower)) return "image";
  if (/\.(glb|gltf|fbx|stl|obj)$/.test(lower)) return "model";
  if (/\.(md|txt|pdf|json)$/.test(lower)) return "doc";
  if (/\.(zip|tgz|gz|dmg|rar)$/.test(lower)) return "archive";
  return "other";
}

export function projectKindFromFiles(name: string, files: PreviewFile[]): ProjectKind {
  const lower = name.toLowerCase();
  if (files.some((f) => f.kind === "html") || /game|vr|flat|hem|fall|splat|god los/.test(lower)) return "game";
  if (files.some((f) => f.kind === "audio") || /puma|logic|beat|master/.test(lower)) return "music";
  if (files.some((f) => f.kind === "model") || /meshy|glb|blender/.test(lower)) return "model3d";
  if (files.some((f) => f.kind === "video")) return "video";
  if (/\.(md|txt)$/.test(lower) || files.some((f) => f.kind === "doc")) return "docs";
  return "tool";
}

export function whyFor(kind: PreviewFile["kind"], name: string): string {
  if (kind === "html") return `${name} is a playable or UI surface.`;
  if (kind === "audio") return `${name} is a music bounce or session export.`;
  if (kind === "video") return `${name} is a video clip or edit export.`;
  if (kind === "model") return `${name} is a 3D asset for a game or figure.`;
  if (kind === "image") return `${name} is reference or project art.`;
  if (kind === "archive") return `${name} is a packed project or installer.`;
  if (kind === "doc") return `${name} explains the project or a plan.`;
  return `${name} is supporting material.`;
}
