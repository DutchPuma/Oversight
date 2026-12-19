import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { isAllowedWrite } from "@/lib/csrf";
import { allowedRoots } from "@/lib/locations";
import { isPublishedHost, resolveSafePath } from "@/lib/scan";

export async function POST(request: Request) {
  if (!isAllowedWrite(request)) {
    return Response.json({ error: "Cross-site writes are blocked." }, { status: 403 });
  }
  if (isPublishedHost()) {
    return Response.json(
      { error: "Show in Finder works when Oversight is running on the Mac that holds the files." },
      { status: 400 },
    );
  }

  const body = (await request.json().catch(() => null)) as { path?: string } | null;
  const requested = body?.path?.trim() ?? "";
  if (!requested || requested.length > 1000 || requested.includes("\0")) {
    return Response.json({ error: "A folder path is required." }, { status: 400 });
  }

  const roots = await allowedRoots();
  const safe = await resolveSafePath(roots, requested);
  if (!safe) {
    return Response.json(
      { error: "The drive is not connected, or that path is outside the locations Oversight can see." },
      { status: 404 },
    );
  }

  const info = await stat(/* turbopackIgnore: true */ safe).catch(() => null);
  if (!info) {
    return Response.json({ error: "The drive is not connected." }, { status: 404 });
  }

  if (process.platform === "darwin") {
    spawn("open", ["-R", safe], { detached: true, stdio: "ignore" }).unref();
  } else {
    const folder = info.isDirectory() ? safe : path.dirname(safe);
    spawn("xdg-open", [folder], { detached: true, stdio: "ignore" }).unref();
  }

  return Response.json({ ok: true });
}
