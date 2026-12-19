import { isAllowedWrite } from "@/lib/csrf";
import { sql } from "@/lib/db";

const STATUSES = new Set(["active", "prototype", "paused", "archive", ""]);

export async function POST(request: Request) {
  if (!isAllowedWrite(request)) {
    return Response.json({ error: "Cross-site writes are blocked." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as
    | { projectId?: string; why?: string; status?: string }
    | null;
  const projectId = body?.projectId?.trim() ?? "";
  const why = (body?.why ?? "").slice(0, 500);
  const status = body?.status ?? "";

  if (!projectId || projectId.length > 400) {
    return Response.json({ error: "A project id is required." }, { status: 400 });
  }
  if (!STATUSES.has(status)) {
    return Response.json({ error: "Unknown status." }, { status: 400 });
  }

  await sql(
    `insert into project_notes (project_id, why, status, updated_at)
     values ($1, $2, $3, now())
     on conflict (project_id) do update
     set why = excluded.why, status = excluded.status, updated_at = now()`,
    [projectId, why, status],
  );

  return Response.json({ ok: true });
}
