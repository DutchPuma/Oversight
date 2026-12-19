import { catalogLoose, catalogProjects } from "@/lib/catalog";
import { sql } from "@/lib/db";
import { existingRoots, scanRoots } from "@/lib/scan";
import type { Project, WorkspacePayload } from "@/lib/types";

type NoteRow = { project_id: string; why: string; status: string };

export async function GET() {
  const roots = await existingRoots();
  const notes = await sql<NoteRow>("select project_id, why, status from project_notes").catch(() => []);
  const noteMap = new Map(notes.map((n) => [n.project_id, n]));

  let projects: Project[] = catalogProjects;
  let loose = catalogLoose;
  let mode: WorkspacePayload["mode"] = "catalog";

  if (roots.length > 0) {
    const scanned = await scanRoots(roots);
    if (scanned.projects.length > 0 || scanned.loose.length > 0) {
      mode = "local";
      projects = mergeProjects(catalogProjects, scanned.projects);
      loose = scanned.loose.length > 0 ? scanned.loose : catalogLoose;
    }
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
    roots: roots.map((root) => root.split("/").slice(-1)[0] ?? root),
    rootPaths: roots,
    projects,
    loose,
    scannedAt: new Date().toISOString(),
  };
  return Response.json(payload);
}

function mergeProjects(catalog: Project[], scanned: Project[]): Project[] {
  const used = new Set<string>();
  const merged = catalog.map((item) => {
    const match = scanned.find((scan) => namesMatch(item, scan));
    if (!match) return item;
    used.add(match.id);
    return {
      ...item,
      location: match.location,
      updated: match.updated,
      files: match.files.length > 0 ? match.files : item.files,
      source: "scan" as const,
    };
  });
  for (const scan of scanned) {
    if (!used.has(scan.id)) merged.push(scan);
  }
  return merged;
}

function namesMatch(catalog: Project, scan: Project): boolean {
  const a = catalog.name.toLowerCase();
  const b = scan.name.toLowerCase();
  const loc = catalog.location.toLowerCase();
  return b.includes(a) || a.includes(b) || loc.includes(b);
}
