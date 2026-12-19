import { randomUUID } from "node:crypto";
import path from "node:path";
import { sql } from "@/lib/db";
import {
  defaultRoots,
  detectVolumes,
  existingDefaultRoots,
  isPublishedHost,
  readableDirectory,
  resolveLocationPath,
} from "@/lib/scan";
import { forgetSnapshot, loadSnapshot } from "@/lib/snapshots";
import type { DetectedVolume, LocationKind, WorkspaceLocation } from "@/lib/types";

const KINDS = new Set<LocationKind>(["folder", "drive", "network"]);

type LocationRow = {
  id: string;
  name: string;
  kind: string;
  path: string;
};

export function isLocationKind(value: string): value is LocationKind {
  return KINDS.has(value as LocationKind);
}

export async function listSavedLocations(): Promise<LocationRow[]> {
  return sql<LocationRow>("select id, name, kind, path from workspace_locations order by created_at asc").catch(() => []);
}

export async function allowedRoots(): Promise<string[]> {
  if (isPublishedHost()) return [];
  const roots = await existingDefaultRoots();
  const saved = await listSavedLocations();
  for (const location of saved) {
    const ready = await readableDirectory(location.path);
    if (ready && !roots.includes(ready)) roots.push(ready);
  }
  return roots;
}

export async function describeLocations(): Promise<{
  serverScan: boolean;
  locations: WorkspaceLocation[];
  volumes: DetectedVolume[];
}> {
  const serverScan = !isPublishedHost();
  const locations: WorkspaceLocation[] = [];
  if (serverScan) {
    for (const root of await existingDefaultRoots()) {
      locations.push({
        id: `builtin:${root}`,
        name: path.basename(root) || root,
        kind: "folder",
        source: "builtin",
        path: root,
        status: "ready",
        detail: "Found on this computer",
      });
    }
  }
  for (const row of await listSavedLocations()) {
    const ready = serverScan ? await readableDirectory(row.path) : null;
    locations.push({
      id: row.id,
      name: row.name,
      kind: isLocationKind(row.kind) ? row.kind : "folder",
      source: "server",
      path: row.path,
      status: ready ? "ready" : "missing",
      detail: ready
        ? row.path
        : row.kind === "folder"
          ? "This folder is not available. Projects from the last scan stay in the room."
          : "This drive is not connected. Projects from the last scan stay in the room.",
    });
  }
  return {
    serverScan,
    locations,
    volumes: await detectVolumes(),
  };
}

export async function addLocation(input: {
  kind: string;
  path: string;
  name?: string;
}): Promise<{ location: WorkspaceLocation } | { error: string; status: number }> {
  if (isPublishedHost()) {
    return {
      error: "This hosted Oversight cannot see disks on your computer. Choose the folder in the browser instead.",
      status: 400,
    };
  }
  if (!isLocationKind(input.kind)) return { error: "Choose a folder, drive, or network location.", status: 400 };

  const resolved = await resolveLocationPath(input.path, input.kind);
  if ("error" in resolved) return { error: resolved.error, status: 400 };

  const existing = await listSavedLocations();
  if (existing.length >= 20) return { error: "Oversight can keep 20 added locations.", status: 400 };
  if (existing.some((row) => row.path === resolved.path)) {
    return { error: "That location is already in Oversight.", status: 400 };
  }

  const name = (input.name?.trim() || path.basename(resolved.path) || "Location").slice(0, 80);
  const id = randomUUID();
  await sql(
    "insert into workspace_locations (id, name, kind, path) values ($1, $2, $3, $4)",
    [id, name, input.kind, resolved.path],
  );
  return {
    location: {
      id,
      name,
      kind: input.kind,
      source: "server",
      path: resolved.path,
      status: "ready",
      detail: resolved.path,
    },
  };
}

export async function removeLocation(id: string): Promise<boolean> {
  if (!id || id.startsWith("builtin:") || id.length > 80) return false;
  const rows = await sql<{ path: string }>("delete from workspace_locations where id = $1 returning path", [id]);
  if (rows[0]?.path) await forgetSnapshot(rows[0].path);
  return rows.length > 0;
}

export async function missingRememberedRoots(): Promise<{ path: string; reason: string }[]> {
  if (isPublishedHost()) return [];
  const missing: { path: string; reason: string }[] = [];
  const seen = new Set<string>();

  for (const row of await listSavedLocations()) {
    const ready = await readableDirectory(row.path);
    if (ready) continue;
    const snapshot = await loadSnapshot(row.path);
    if (!snapshot) continue;
    seen.add(row.path);
    missing.push({
      path: row.path,
      reason: row.kind === "folder" ? "This folder is not available." : "This drive is not connected.",
    });
  }

  for (const root of defaultRoots()) {
    if (seen.has(root)) continue;
    const ready = await readableDirectory(root);
    if (ready) continue;
    const snapshot = await loadSnapshot(root);
    if (!snapshot) continue;
    missing.push({ path: root, reason: "This folder is not available." });
  }

  return missing;
}
