import path from "node:path";
import { catalogLoose, catalogProjects } from "@/lib/catalog";
import { sql } from "@/lib/db";
import { listHomes } from "@/lib/homes";
import { allowedRoots, describeLocations, missingRememberedRoots } from "@/lib/locations";
import { defaultRoots, isPublishedHost, readableDirectory, scanRoot } from "@/lib/scan";
import { loadSnapshot, markOffline, saveSnapshot } from "@/lib/snapshots";
import { fileKeyFor, withSuggestions } from "@/lib/suggest";
import type { PreviewFile, Project, WorkspacePayload } from "@/lib/types";

type NoteRow = { project_id: string; why: string; status: string };

export async function GET() {
  const roots = await allowedRoots();
  const described = await describeLocations();
  const notes = await sql<NoteRow>("select project_id, why, status from project_notes").catch(() => []);
  const noteMap = new Map(notes.map((n) => [n.project_id, n]));
  const homes = await listHomes();

  let projects: Project[] = catalogProjects;
  let loose: PreviewFile[] = catalogLoose;
  let mode: WorkspacePayload["mode"] = "catalog";

  const liveProjects: Project[] = [];
  const liveLoose: PreviewFile[] = [];
  for (const root of roots) {
    const scanned = await scanRoot(root);
    if (!scanned) continue;
    const snapshot = { projects: scanned.projects, loose: scanned.loose };
    await saveSnapshot(scanned.root, snapshot);
    if (scanned.root !== root) await saveSnapshot(root, snapshot);
    for (const fallback of defaultRoots()) {
      const ready = await readableDirectory(fallback);
      if (ready === scanned.root && fallback !== scanned.root) await saveSnapshot(fallback, snapshot);
    }
    liveProjects.push(...scanned.projects);
    liveLoose.push(...scanned.loose);
  }

  const offlineProjects: Project[] = [];
  const offlineLoose: PreviewFile[] = [];
  for (const missing of await missingRememberedRoots()) {
    const snapshot = await loadSnapshot(missing.path);
    if (!snapshot) continue;
    const offline = markOffline(snapshot, missing.reason);
    offlineProjects.push(...offline.projects);
    offlineLoose.push(...offline.loose);
  }

  if (liveProjects.length > 0 || liveLoose.length > 0 || offlineProjects.length > 0 || offlineLoose.length > 0) {
    mode = "local";
    projects = [...liveProjects, ...offlineProjects].slice(0, 160);
    loose = [...liveLoose, ...offlineLoose].slice(0, 80);
  }

  projects = projects.map((project) => {
    const note = noteMap.get(project.id);
    if (!note) return project;
    return {
      ...project,
      whyHere: note.why || project.whyHere,
      status: (note.status as Project["status"]) || project.status,
    };
  });

  loose = withSuggestions(
    loose.map((file) => {
      const key = fileKeyFor(file);
      return { ...file, fileKey: key, filedWith: homes.get(key) ?? null };
    }),
    projects,
  );

  const payload: WorkspacePayload = {
    mode,
    roots: roots.map((root) => path.basename(root) || root),
    rootPaths: roots,
    projects,
    loose,
    scannedAt: new Date().toISOString(),
    locations: described.locations,
    serverScan: described.serverScan,
    canReveal: !isPublishedHost(),
  };
  return Response.json(payload);
}
