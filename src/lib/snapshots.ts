import { sql } from "@/lib/db";
import type { PreviewFile, Project } from "@/lib/types";

export type RootSnapshot = {
  projects: Project[];
  loose: PreviewFile[];
};

type SnapshotRow = { root_path: string; payload: string };

export async function saveSnapshot(rootPath: string, snapshot: RootSnapshot): Promise<void> {
  const payload = JSON.stringify({
    projects: snapshot.projects.map(stripPreview),
    loose: snapshot.loose.map(stripFile),
  });
  await sql(
    `insert into location_snapshots (root_path, payload, scanned_at)
     values ($1, $2, now())
     on conflict (root_path) do update
     set payload = excluded.payload, scanned_at = now()`,
    [rootPath, payload],
  ).catch(() => undefined);
}

export async function loadSnapshot(rootPath: string): Promise<RootSnapshot | null> {
  const rows = await sql<SnapshotRow>(
    "select root_path, payload from location_snapshots where root_path = $1",
    [rootPath],
  ).catch(() => []);
  const payload = rows[0]?.payload;
  if (!payload) return null;
  try {
    const parsed = JSON.parse(payload) as RootSnapshot;
    if (!Array.isArray(parsed.projects) || !Array.isArray(parsed.loose)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function forgetSnapshot(rootPath: string): Promise<void> {
  await sql("delete from location_snapshots where root_path = $1", [rootPath]).catch(() => undefined);
}

export function markOffline(snapshot: RootSnapshot, reason: string): RootSnapshot {
  return {
    projects: snapshot.projects.map((project) => ({
      ...project,
      availability: "offline",
      offlineReason: reason,
      files: project.files.map((file) => ({
        ...file,
        localPath: undefined,
        previewUrl: undefined,
        availability: "offline",
      })),
    })),
    loose: snapshot.loose.map((file) => ({
      ...file,
      localPath: undefined,
      previewUrl: undefined,
      availability: "offline",
      why: `${file.why} The drive is not connected, so this is the last scan.`,
    })),
  };
}

function stripPreview(project: Project): Project {
  return {
    ...project,
    files: project.files.map(stripFile),
  };
}

function stripFile(file: PreviewFile): PreviewFile {
  return {
    name: file.name,
    kind: file.kind,
    why: file.why,
    localPath: file.localPath,
    updated: file.updated,
    fileKey: file.fileKey,
  };
}
