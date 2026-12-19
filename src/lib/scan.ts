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
        error: `Mount ${network.share} first, then add the mounted folder. Deck reads the share from the computer, not from the raw network address.`,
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

export async function scanRoot(root: string): Promise<{ root: string; projects: Project[]; loose: PreviewFile[] } | null> {
  const rootReal = await readableDirectory(root);
  if (!rootReal) return null;
  const projects: Project[] = [];
  const loose: PreviewFile[] = [];
  const entries = await readdir(/* turbopackIgnore: true */ rootReal, { withFileTypes: true }).catch(() => []);
  for (const entry of entries.slice(0, 80)) {
    if (entry.name.startsWith(".") || SKIP_NAMES.has(entry.name) || isSecretName(entry.name)) continue;
    const full = path.join(/* turbopackIgnore: true */ rootReal, entry.name);
    const safe = await insideRoot(rootReal, full);
    if (!safe) continue;
    const info = await stat(/* turbopackIgnore: true */ safe).catch(() => null);
    if (!info) continue;

    if (info.isDirectory()) {
      const children = await readdir(/* turbopackIgnore: true */ safe, { withFileTypes: true }).catch(() => []);
      const files: PreviewFile[] = [];
      for (const child of children.slice(0, 24)) {
        if (child.name.startsWith(".") || SKIP_NAMES.has(child.name) || isSecretName(child.name)) continue;
        const childPath = path.join(/* turbopackIgnore: true */ safe, child.name);
        const childSafe = await insideRoot(rootReal, childPath);
        if (!childSafe) continue;
        const childInfo = await stat(/* turbopackIgnore: true */ childSafe).catch(() => null);
        const kind = kindFromName(child.name, child.isDirectory());
        files.push({
          name: child.name,
          kind,
          why: whyFor(kind, child.name),
          localPath: childSafe,
          updated: childInfo?.mtime.toISOString().slice(0, 10),
        });
      }
      const kind = projectKindFromFiles(entry.name, files);
      projects.push({
        id: `scan:${safe}`,
        name: entry.name,
        kind,
        purpose: `A ${kind} folder found in ${path.basename(rootReal)}.`,
        whyHere: `This folder sits in ${path.basename(rootReal)} and holds the files listed in Quick Look.`,
        status: "active",
        location: `${path.basename(rootReal)} / ${entry.name}`,
        updated: info.mtime.toISOString().slice(0, 10),
        files: files.slice(0, 8),
        source: "scan",
        availability: "ready",
        folderPath: safe,
        rootPath: rootReal,
      });
    } else if (info.isFile()) {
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

  return { root: rootReal, projects, loose };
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
