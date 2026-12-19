import { isAllowedWrite } from "@/lib/csrf";
import { addLocation, describeLocations, removeLocation } from "@/lib/locations";

export async function GET() {
  return Response.json(await describeLocations());
}

export async function POST(request: Request) {
  if (!isAllowedWrite(request)) {
    return Response.json({ error: "Cross-site writes are blocked." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as
    | { kind?: string; path?: string; name?: string }
    | null;
  const result = await addLocation({
    kind: body?.kind ?? "",
    path: body?.path ?? "",
    name: body?.name,
  });
  if ("error" in result) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return Response.json(result);
}

export async function DELETE(request: Request) {
  if (!isAllowedWrite(request)) {
    return Response.json({ error: "Cross-site writes are blocked." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  const removed = await removeLocation(body?.id?.trim() ?? "");
  if (!removed) return Response.json({ error: "That location could not be removed." }, { status: 404 });
  return Response.json({ ok: true });
}
