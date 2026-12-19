import type { PreviewFile } from "@/lib/types";

export function previewUrl(file: PreviewFile | undefined, roots: string[]): string | null {
  if (!file) return null;
  if (file.previewUrl) return file.previewUrl;
  const localPath = file.localPath;
  if (!localPath) return null;
  const index = roots.findIndex((root) => localPath === root || localPath.startsWith(`${root}/`));
  if (index < 0) return null;
  const relative = localPath.slice(roots[index].length).replace(/^\/+/, "");
  if (!relative) return null;
  const encoded = relative
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `/api/preview/${index}/${encoded}`;
}
