import path from "node:path";
import { catalogLoose, catalogProjects } from "@/lib/catalog";
import { sql } from "@/lib/db";
import { allowedRoots, describeLocations } from "@/lib/locations";
import { scanRoots } from "@/lib/scan";
import type { Project, WorkspacePayload } from "@/lib/types";

type NoteRow = { project_id: string; why: string; status: string };

export async function GET() {
  const roots = await allowedRoots();
  const described = await describeLocations();
  const notes = await sql<NoteRow>("select project_id, why, status from project_notes").catch(() => []);
  const noteMap = new Map(notes.map((n) => [n.project_id, n]));

  let projects: Project[] = catalogProjects;
  let loose = catalogLoose;
  let mode: WorkspacePayload["mode"] = "catalog";

  if (roots.length > 0) {
    const scanned = await scanRoots(roots);
    mode = "local";
    projects = scanned.projects;
    loose = scanned.loose;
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

  const payload: WorkspacePayload = {
    mode,
    roots: roots.map((root) => path.basename(root) || root),
    rootPaths: roots,
    projects,
    loose,
    scannedAt: new Date().toISOString(),
    locations: described.locations,
    serverScan: described.serverScan,
  };
  return Response.json(payload);
}
