export function previewUrl(localPath: string | undefined, roots: string[]): string | null {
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
