import { readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PreviewFile, Project, ProjectKind } from "@/lib/types";

const SKIP_NAMES = new Set([
  "node_modules",
  ".git",
  ".next",
  ".DS_Store",
  "Library",
]);

const SECRET_RE = /(^|\.)env($|\.)|secret|credential|oauth|admin-key|password|token|\.pem$/i;

export function defaultRoots(): string[] {
  const fromEnv = process.env.WORKSPACE_ROOTS?.split(path.delimiter).map((s) => s.trim()).filter(Boolean);
  if (fromEnv && fromEnv.length > 0) return fromEnv;
  const home = os.homedir();
  return [path.join(home, "Downloads"), path.join(home, "Documents")];
}

export async function existingRoots(): Promise<string[]> {
  const roots: string[] = [];
  for (const root of defaultRoots()) {
    try {
      const info = await stat(root);
      if (info.isDirectory()) roots.push(root);
    } catch {
      // Root is absent on this machine.
    }
  }
  return roots;
}

export function isSecretName(name: string): boolean {
  return SECRET_RE.test(name);
}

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

function projectKindFromFiles(name: string, files: PreviewFile[]): ProjectKind {
  const lower = name.toLowerCase();
  if (files.some((f) => f.kind === "html") || /game|vr|flat|hem|fall|splat|god los/.test(lower)) return "game";
  if (files.some((f) => f.kind === "audio") || /puma|logic|beat|master/.test(lower)) return "music";
  if (files.some((f) => f.kind === "model") || /meshy|glb|blender/.test(lower)) return "model3d";
  if (files.some((f) => f.kind === "video")) return "video";
  if (/\.(md|txt)$/.test(lower) || files.some((f) => f.kind === "doc")) return "docs";
  return "tool";
}

function whyFor(kind: PreviewFile["kind"], name: string): string {
  if (kind === "html") return `${name} is a playable or UI surface.`;
  if (kind === "audio") return `${name} is a music bounce or session export.`;
  if (kind === "video") return `${name} is a video clip or edit export.`;
  if (kind === "model") return `${name} is a 3D asset for a game or figure.`;
  if (kind === "image") return `${name} is reference or project art.`;
  if (kind === "archive") return `${name} is a packed project or installer.`;
  if (kind === "doc") return `${name} explains the project or a plan.`;
  return `${name} is supporting material.`;
}

export async function scanRoots(roots: string[]): Promise<{ projects: Project[]; loose: PreviewFile[] }> {
  const projects: Project[] = [];
  const loose: PreviewFile[] = [];

  for (const root of roots) {
    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith(".") || SKIP_NAMES.has(entry.name) || isSecretName(entry.name)) continue;
      const full = path.join(root, entry.name);
      const info = await stat(full).catch(() => null);
      if (!info) continue;

      if (entry.isDirectory()) {
        const children = await readdir(full, { withFileTypes: true }).catch(() => []);
        const files: PreviewFile[] = [];
        for (const child of children.slice(0, 24)) {
          if (child.name.startsWith(".") || SKIP_NAMES.has(child.name) || isSecretName(child.name)) continue;
          const childPath = path.join(full, child.name);
          const kind = kindFromName(child.name, child.isDirectory());
          files.push({
            name: child.name,
            kind,
            why: whyFor(kind, child.name),
            localPath: childPath,
          });
        }
        const kind = projectKindFromFiles(entry.name, files);
        projects.push({
          id: `scan:${full}`,
          name: entry.name,
          kind,
          purpose: `A ${kind} folder found on this machine.`,
          whyHere: `This folder sits in ${path.basename(root)} and holds the files listed in Quick Look.`,
          status: "active",
          location: `${path.basename(root)} / ${entry.name}`,
          updated: info.mtime.toISOString().slice(0, 10),
          files: files.slice(0, 8),
          source: "scan",
        });
      } else {
        const kind = kindFromName(entry.name, false);
        loose.push({
          name: entry.name,
          kind,
          why: whyFor(kind, entry.name),
          localPath: full,
        });
      }
    }
  }

  return { projects, loose: loose.slice(0, 40) };
}

export function resolveSafePath(roots: string[], requested: string): string | null {
  const resolved = path.resolve(requested);
  if (isSecretName(path.basename(resolved))) return null;
  for (const root of roots) {
    const rootResolved = path.resolve(root);
    if (resolved === rootResolved || resolved.startsWith(rootResolved + path.sep)) {
      return resolved;
    }
  }
  return null;
}
