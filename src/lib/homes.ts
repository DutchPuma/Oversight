import { sql } from "@/lib/db";
import type { FiledHome } from "@/lib/types";

type HomeRow = { file_key: string; project_id: string; project_name: string };

export async function listHomes(): Promise<Map<string, FiledHome>> {
  const rows = await sql<HomeRow>("select file_key, project_id, project_name from loose_homes").catch(() => []);
  return new Map(rows.map((row) => [row.file_key, { projectId: row.project_id, projectName: row.project_name }]));
}

export async function confirmHome(input: {
  fileKey: string;
  projectId: string;
  projectName: string;
}): Promise<{ ok: true } | { error: string }> {
  const fileKey = input.fileKey.trim();
  const projectId = input.projectId.trim();
  const projectName = input.projectName.trim().slice(0, 120);
  if (!fileKey || fileKey.length > 800 || fileKey.includes("\0")) {
    return { error: "A file is required." };
  }
  if (!projectId || projectId.length > 400 || !projectName) {
    return { error: "A project is required." };
  }
  await sql(
    `insert into loose_homes (file_key, project_id, project_name, confirmed_at)
     values ($1, $2, $3, now())
     on conflict (file_key) do update
     set project_id = excluded.project_id, project_name = excluded.project_name, confirmed_at = now()`,
    [fileKey, projectId, projectName],
  );
  return { ok: true };
}
