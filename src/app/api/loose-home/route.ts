import { isAllowedWrite } from "@/lib/csrf";
import { confirmHome } from "@/lib/homes";

export async function POST(request: Request) {
  if (!isAllowedWrite(request)) {
    return Response.json({ error: "Cross-site writes are blocked." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as
    | { fileKey?: string; projectId?: string; projectName?: string }
    | null;
  const result = await confirmHome({
    fileKey: body?.fileKey ?? "",
    projectId: body?.projectId ?? "",
    projectName: body?.projectName ?? "",
  });
  if ("error" in result) return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ ok: true, moved: false });
}
