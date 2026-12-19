import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { allowedRoots } from "@/lib/locations";
import { isSecretName, resolveSafePath } from "@/lib/scan";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const roots = await allowedRoots();
  if (roots.length === 0) {
    return new Response("Local preview is only available when Oversight can see your folders.", { status: 404 });
  }

  const parts = (await context.params).path ?? [];
  const rootIndex = Number(parts[0]);
  const relative = parts.slice(1);
  if (!Number.isInteger(rootIndex) || rootIndex < 0 || rootIndex >= roots.length) {
    return new Response("Unknown folder.", { status: 400 });
  }
  if (relative.length === 0 || relative.some((part) => part === ".." || part.includes("\0") || isSecretName(part))) {
    return new Response("Bad path", { status: 400 });
  }

  const requested = path.join(roots[rootIndex], ...relative);
  const safe = await resolveSafePath(roots, requested);
  if (!safe) {
    return new Response("Not found", { status: 404 });
  }

  const info = await stat(/* turbopackIgnore: true */ safe).catch(() => null);
  if (!info || !info.isFile() || info.size > 80 * 1024 * 1024) {
    return new Response("Not found", { status: 404 });
  }

  const ext = path.extname(safe).toLowerCase();
  const type = TYPES[ext];
  if (!type) {
    return new Response("This file type is not previewed.", { status: 415 });
  }

  const data = await readFile(/* turbopackIgnore: true */ safe);
  if (ext === ".html" || ext === ".htm") {
    const folder = relative.slice(0, -1).map((part) => encodeURIComponent(part)).join("/");
    const base = `/api/preview/${rootIndex}/${folder ? `${folder}/` : ""}`;
    const html = withBase(data.toString("utf8"), base);
    return new Response(html, {
      headers: {
        "content-type": type,
        "cache-control": "no-store",
      },
    });
  }
  return new Response(data, {
    headers: {
      "content-type": type,
      "cache-control": "no-store",
    },
  });
}

function withBase(html: string, base: string): string {
  const tag = `<base href="${base}">`;
  if (/<base\s/i.test(html)) return html;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (match) => `${match}${tag}`);
  return `${tag}${html}`;
}
