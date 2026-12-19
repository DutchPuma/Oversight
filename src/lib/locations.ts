import { randomUUID } from "node:crypto";
import path from "node:path";
import { sql } from "@/lib/db";
import {
  detectVolumes,
  existingDefaultRoots,
  isPublishedHost,
  readableDirectory,
  resolveLocationPath,
} from "@/lib/scan";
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
      detail: ready ? row.path : "This path is not available on the computer running Deck.",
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
      error: "This hosted Deck cannot see disks on your computer. Choose the folder in the browser instead.",
      status: 400,
    };
  }
  if (!isLocationKind(input.kind)) return { error: "Choose a folder, drive, or network location.", status: 400 };

  const resolved = await resolveLocationPath(input.path, input.kind);
  if ("error" in resolved) return { error: resolved.error, status: 400 };

  const existing = await listSavedLocations();
  if (existing.length >= 20) return { error: "Deck can keep 20 added locations.", status: 400 };
  if (existing.some((row) => row.path === resolved.path)) {
    return { error: "That location is already in Deck.", status: 400 };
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
  const rows = await sql<{ id: string }>("delete from workspace_locations where id = $1 returning id", [id]);
  return rows.length > 0;
}
