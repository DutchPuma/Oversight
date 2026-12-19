import { readdir, realpath, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { kindFromName, projectKindFromFiles, whyFor } from "@/lib/scan-shared";
import type { DetectedVolume, LocationKind, PreviewFile, Project } from "@/lib/types";

export { kindFromName, projectKindFromFiles, whyFor };

const SKIP_NAMES = new Set([
  "node_modules",
  ".git",
  ".next",
  ".DS_Store",
  "Library",
]);

const SECRET_RE = /(^|\.)env($|\.)|secret|credential|oauth|admin-key|password|token|\.pem$/i;

const BLOCKED_ROOTS = new Set([
  "/",
  "/etc",
  "/usr",
  "/bin",
  "/sbin",
  "/System",
  "/private",
  "/proc",
  "/dev",
  "/sys",
  "/root",
  "/var",
  "/boot",
  "/lib",
  "/opt",
  "/Applications",
]);

const VOLUME_PARENTS = ["/Volumes", "/media", "/mnt", "/run/media"];

export function isPublishedHost(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

export function defaultRoots(): string[] {
  const fromEnv = process.env.WORKSPACE_ROOTS?.split(path.delimiter).map((s) => s.trim()).filter(Boolean);
  if (fromEnv && fromEnv.length > 0) return fromEnv;
  const home = os.homedir();
  return [path.join(home, "Downloads"), path.join(home, "Documents")];
}

export async function existingDefaultRoots(): Promise<string[]> {
  if (isPublishedHost()) return [];
  const roots: string[] = [];
  for (const root of defaultRoots()) {
    const ready = await readableDirectory(root);
    if (ready) roots.push(ready);
  }
  return roots;
}

export function isSecretName(name: string): boolean {
  return SECRET_RE.test(name);
}

export async function readableDirectory(input: string): Promise<string | null> {
  try {
    const resolved = await realpath(/* turbopackIgnore: true */ input);
    const info = await stat(/* turbopackIgnore: true */ resolved);
    if (!info.isDirectory()) return null;
    return resolved;
  } catch {
    return null;
  }
}

export function blockedRoot(resolved: string): boolean {
  if (BLOCKED_ROOTS.has(resolved)) return true;
  const base = path.basename(resolved);
  return isSecretName(base) || resolved.split(path.sep).some((part) => isSecretName(part));
}

export async function detectVolumes(): Promise<DetectedVolume[]> {
  if (isPublishedHost()) return [];
  const found: DetectedVolume[] = [];
  for (const parent of VOLUME_PARENTS) {
    const entries = await readdir(/* turbopackIgnore: true */ parent, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const full = path.join(/* turbopackIgnore: true */ parent, entry.name);
      const ready = await readableDirectory(full);
      if (!ready || blockedRoot(ready)) continue;
      found.push({
        name: entry.name,
        path: ready,
        kind: parent === "/Volumes" || parent === "/media" || parent === "/run/media" ? "drive" : "folder",
      });
    }
  }
  return found.slice(0, 24);
}

export async function resolveLocationPath(input: string, kind: LocationKind): Promise<{ path: string } | { error: string }> {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 500) return { error: "Enter a folder path." };

  const network = parseNetworkAddress(trimmed);
  if (network) {
    const mounted = await findMountedShare(network.share, network.rest);
    if (!mounted) {
      return {
        error: `Mount ${network.share} first, then add the mounted folder. Oversight reads the share from the computer, not from the raw network address.`,
      };
    }
    return validateResolved(mounted);
  }

  if (kind === "network" && !path.isAbsolute(trimmed) && !trimmed.startsWith("\\\\")) {
    return { error: "Use a mounted path, or an address such as smb://server/share." };
  }

  if (!path.isAbsolute(trimmed)) {
    return { error: "Use a full path, such as /Volumes/Studio SSD or /Users/you/Projects." };
  }

  const ready = await readableDirectory(trimmed);
  if (!ready) return { error: "That folder is not available on this computer." };
  return validateResolved(ready);
}

function validateResolved(resolved: string): { path: string } | { error: string } {
  if (blockedRoot(resolved)) return { error: "That location is too broad or protected to scan." };
  return { path: resolved };
}

function parseNetworkAddress(input: string): { share: string; rest: string[] } | null {
  const urlMatch = input.match(/^(smb|afp|nfs):\/\/[^/]+\/([^/]+)(?:\/(.*))?$/i);
  if (urlMatch) {
    return {
      share: decodeURIComponent(urlMatch[2]),
      rest: (urlMatch[3] ?? "").split("/").filter(Boolean).map((part) => decodeURIComponent(part)),
    };
  }
  const unc = input.match(/^\\\\[^\\]+\\([^\\]+)(?:\\(.*))?$/);
  if (unc) {
    return {
      share: unc[1],
      rest: (unc[2] ?? "").split("\\").filter(Boolean),
    };
  }
  return null;
}

async function findMountedShare(share: string, rest: string[]): Promise<string | null> {
  const volumes = await detectVolumes();
  const match = volumes.find((volume) => volume.name.toLowerCase() === share.toLowerCase());
  if (!match) return null;
  if (rest.some((part) => part === ".." || part.includes("\0") || isSecretName(part))) return null;
  const target = rest.length > 0 ? path.join(match.path, ...rest) : match.path;
  return readableDirectory(target);
}

export async function scanRoots(roots: string[]): Promise<{ projects: Project[]; loose: PreviewFile[] }> {
  const projects: Project[] = [];
  const loose: PreviewFile[] = [];
  for (const root of roots) {
    const scanned = await scanRoot(root);
    if (!scanned) continue;
    projects.push(...scanned.projects);
    loose.push(...scanned.loose);
  }
  return { projects: projects.slice(0, 80), loose: loose.slice(0, 40) };
}

const MAX_DEPTH = 4;
const MAX_PROJECTS = 120;
const MAX_LOOSE = 60;
const PROJECT_FILE = /\.(html?|wav|mp3|aiff?|flac|m4a|ogg|mp4|mov|webm|glb|gltf|fbx|blend|flp|logicx)$/i;
const PROJECT_MARKERS = new Set(["package.json", "index.html", "Cargo.toml", "project.json"]);

export async function scanRoot(root: string): Promise<{ root: string; projects: Project[]; loose: PreviewFile[] } | null> {
  const rootReal = await readableDirectory(root);
  if (!rootReal) return null;
  const projects: Project[] = [];
  const loose: PreviewFile[] = [];
  await walkFolder(rootReal, rootReal, [], 0, projects, loose);
  return { root: rootReal, projects: projects.slice(0, MAX_PROJECTS), loose: loose.slice(0, MAX_LOOSE) };
}

async function walkFolder(
  rootReal: string,
  folder: string,
  parts: string[],
  depth: number,
  projects: Project[],
  loose: PreviewFile[],
) {
  if (projects.length >= MAX_PROJECTS) return;
  const entries = await readdir(/* turbopackIgnore: true */ folder, { withFileTypes: true }).catch(() => []);
  for (const entry of entries.slice(0, 80)) {
    if (projects.length >= MAX_PROJECTS) return;
    if (entry.name.startsWith(".") || SKIP_NAMES.has(entry.name) || isSecretName(entry.name)) continue;
    const full = path.join(/* turbopackIgnore: true */ folder, entry.name);
    const safe = await insideRoot(rootReal, full);
    if (!safe) continue;
    const info = await stat(/* turbopackIgnore: true */ safe).catch(() => null);
    if (!info) continue;

    if (info.isDirectory()) {
      const children = await listPreviewFiles(rootReal, safe);
      const nested = await childDirectories(rootReal, safe);
      const fileEntries = children.filter((child) => !nested.includes(child.name));
      const projectLike = isProjectFolder(fileEntries, nested);
      if (projectLike || depth + 1 >= MAX_DEPTH || nested.length === 0) {
        projects.push(makeProject(rootReal, safe, entry.name, [...parts, entry.name], children, info.mtime));
      } else {
        await walkFolder(rootReal, safe, [...parts, entry.name], depth + 1, projects, loose);
      }
    } else if (info.isFile() && loose.length < MAX_LOOSE) {
      const kind = kindFromName(entry.name, false);
      loose.push({
        name: entry.name,
        kind,
        why: whyFor(kind, entry.name),
        localPath: safe,
        updated: info.mtime.toISOString().slice(0, 10),
        fileKey: safe,
        availability: "ready",
      });
    }
  }
}

async function listPreviewFiles(rootReal: string, folder: string): Promise<PreviewFile[]> {
  const files: PreviewFile[] = [];
  await collectPreviewFiles(rootReal, folder, "", 0, files);
  return files;
}

async function collectPreviewFiles(
  rootReal: string,
  folder: string,
  prefix: string,
  depth: number,
  files: PreviewFile[],
) {
  if (files.length >= 40) return;
  const children = await readdir(/* turbopackIgnore: true */ folder, { withFileTypes: true }).catch(() => []);
  for (const child of children.slice(0, 40)) {
    if (files.length >= 40) return;
    if (child.name.startsWith(".") || SKIP_NAMES.has(child.name) || isSecretName(child.name)) continue;
    const childPath = path.join(/* turbopackIgnore: true */ folder, child.name);
    const childSafe = await insideRoot(rootReal, childPath);
    if (!childSafe) continue;
    if (child.isDirectory()) {
      if (depth < 1) await collectPreviewFiles(rootReal, childSafe, prefix ? `${prefix}/${child.name}` : child.name, depth + 1, files);
      continue;
    }
    const childInfo = await stat(/* turbopackIgnore: true */ childSafe).catch(() => null);
    const kind = kindFromName(child.name, false);
    const name = prefix ? `${prefix}/${child.name}` : child.name;
    files.push({
      name,
      kind,
      why: whyFor(kind, child.name),
      localPath: childSafe,
      updated: childInfo?.mtime.toISOString().slice(0, 10),
    });
  }
}

function rankPreviewFiles(files: PreviewFile[]): PreviewFile[] {
  const rank = (file: PreviewFile) => {
    if (file.kind === "html") return 0;
    if (file.kind === "audio") return 1;
    if (file.kind === "video") return 2;
    if (file.kind === "model") return 3;
    if (file.kind === "image") return 4;
    return 5;
  };
  return [...files].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

async function childDirectories(rootReal: string, folder: string): Promise<string[]> {
  const children = await readdir(/* turbopackIgnore: true */ folder, { withFileTypes: true }).catch(() => []);
  const dirs: string[] = [];
  for (const child of children) {
    if (!child.isDirectory() || child.name.startsWith(".") || SKIP_NAMES.has(child.name) || isSecretName(child.name)) continue;
    const safe = await insideRoot(rootReal, path.join(/* turbopackIgnore: true */ folder, child.name));
    if (safe) dirs.push(child.name);
  }
  return dirs;
}

function isProjectFolder(files: PreviewFile[], nested: string[]): boolean {
  if (files.some((file) => PROJECT_MARKERS.has(file.name) || PROJECT_FILE.test(file.name))) return true;
  if (nested.length === 0 && files.length > 0) return true;
  return files.some((file) => file.kind !== "other") && nested.length <= 1;
}

function makeProject(
  rootReal: string,
  safe: string,
  name: string,
  parts: string[],
  files: PreviewFile[],
  mtime: Date,
): Project {
  const kind = projectKindFromFiles(name, files);
  const place = [path.basename(rootReal), ...parts].join(" / ");
  return {
    id: `scan:${safe}`,
    name,
    kind,
    purpose: `A ${kind} folder found in ${path.basename(rootReal)}.`,
    whyHere: `This folder sits in ${place} and holds the files listed in Quick Look.`,
    status: "active",
    location: place,
    updated: mtime.toISOString().slice(0, 10),
    files: rankPreviewFiles(files).slice(0, 12),
    source: "scan",
    availability: "ready",
    folderPath: safe,
    rootPath: rootReal,
  };
}

async function insideRoot(rootReal: string, candidate: string): Promise<string | null> {
  try {
    const resolved = await realpath(/* turbopackIgnore: true */ candidate);
    if (resolved === rootReal || resolved.startsWith(rootReal + path.sep)) return resolved;
    return null;
  } catch {
    return null;
  }
}

export async function resolveSafePath(roots: string[], requested: string): Promise<string | null> {
  if (isSecretName(path.basename(requested))) return null;
  let resolved: string;
  try {
    resolved = await realpath(/* turbopackIgnore: true */ requested);
  } catch {
    return null;
  }
  for (const root of roots) {
    const rootResolved = await readableDirectory(root);
    if (!rootResolved) continue;
    if (resolved === rootResolved || resolved.startsWith(rootResolved + path.sep)) {
      return resolved;
    }
  }
  return null;
}
