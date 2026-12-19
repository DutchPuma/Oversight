import { kindFromName, projectKindFromFiles, whyFor } from "@/lib/scan-shared";
import type { LocationKind, PreviewFile, Project, WorkspaceLocation } from "@/lib/types";

const DB_NAME = "deck-locations";
const STORE = "handles";

type StoredHandle = {
  id: string;
  name: string;
  kind: LocationKind;
  handle: FileSystemDirectoryHandle;
};

type DirectoryHandle = FileSystemDirectoryHandle & {
  values: () => AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle>;
  queryPermission?: (descriptor: { mode: "read" }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: "read" }) => Promise<PermissionState>;
};

const objectUrls: string[] = [];

export function browserPickerAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

export async function pickBrowserLocation(kind: LocationKind): Promise<WorkspaceLocation> {
  if (!window.showDirectoryPicker) {
    throw new Error("This browser cannot open a folder picker. Use Chrome, or run Deck on the computer that holds the files.");
  }
  const handle = (await window.showDirectoryPicker({ mode: "read" })) as DirectoryHandle;
  const stored: StoredHandle = {
    id: crypto.randomUUID(),
    name: handle.name || labelFor(kind),
    kind,
    handle,
  };
  await saveHandle(stored);
  return {
    id: stored.id,
    name: stored.name,
    kind,
    source: "browser",
    status: "ready",
    detail: "Chosen in this browser",
  };
}

export async function reconnectBrowserLocation(id: string): Promise<void> {
  const stored = (await listHandles()).find((item) => item.id === id);
  if (!stored) throw new Error("That browser folder is no longer saved.");
  const handle = stored.handle as DirectoryHandle;
  const permission = handle.requestPermission
    ? await handle.requestPermission({ mode: "read" })
    : "granted";
  if (permission !== "granted") throw new Error("Deck still needs permission to read that folder.");
}

export async function removeBrowserLocation(id: string): Promise<void> {
  const db = await openDb();
  await requestAsPromise(db.transaction(STORE, "readwrite").objectStore(STORE).delete(id));
  db.close();
}

export async function scanBrowserLibrary(): Promise<{
  locations: WorkspaceLocation[];
  projects: Project[];
  loose: PreviewFile[];
}> {
  revokeObjectUrls();
  const locations: WorkspaceLocation[] = [];
  const projects: Project[] = [];
  const loose: PreviewFile[] = [];

  for (const stored of await listHandles()) {
    const handle = stored.handle as DirectoryHandle;
    const permission = handle.queryPermission ? await handle.queryPermission({ mode: "read" }) : "granted";
    if (permission !== "granted") {
      locations.push({
        id: stored.id,
        name: stored.name,
        kind: stored.kind,
        source: "browser",
        status: "permission",
        detail: "Reconnect this folder to read it again.",
      });
      continue;
    }

    locations.push({
      id: stored.id,
      name: stored.name,
      kind: stored.kind,
      source: "browser",
      status: "ready",
      detail: "Chosen in this browser",
    });

    let count = 0;
    for await (const entry of handle.values()) {
      if (count >= 80) break;
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      count += 1;
      if (entry.kind === "directory") {
        const files = await readChildren(entry as DirectoryHandle);
        const kind = projectKindFromFiles(entry.name, files);
        projects.push({
          id: `browser:${stored.id}:${entry.name}`,
          name: entry.name,
          kind,
          purpose: `A ${kind} folder from ${stored.name}.`,
          whyHere: `This folder sits in ${stored.name} and holds the files listed in Quick Look.`,
          status: "active",
          location: `${stored.name} / ${entry.name}`,
          updated: new Date().toISOString().slice(0, 10),
          files: files.slice(0, 8),
          source: "scan",
        });
      } else {
        const file = await (entry as FileSystemFileHandle).getFile();
        const kind = kindFromName(entry.name, false);
        loose.push({
          name: entry.name,
          kind,
          why: whyFor(kind, entry.name),
          previewUrl: previewable(kind) ? rememberUrl(file) : undefined,
        });
      }
    }
  }

  return { locations, projects: projects.slice(0, 80), loose: loose.slice(0, 40) };
}

async function readChildren(directory: DirectoryHandle): Promise<PreviewFile[]> {
  const files: PreviewFile[] = [];
  for await (const child of directory.values()) {
    if (files.length >= 24) break;
    if (child.name.startsWith(".")) continue;
    const kind = kindFromName(child.name, child.kind === "directory");
    let preview: string | undefined;
    if (child.kind === "file" && previewable(kind)) {
      const file = await (child as FileSystemFileHandle).getFile();
      if (file.size <= 80 * 1024 * 1024) preview = rememberUrl(file);
    }
    files.push({
      name: child.name,
      kind,
      why: whyFor(kind, child.name),
      previewUrl: preview,
    });
  }
  return files;
}

function previewable(kind: PreviewFile["kind"]): boolean {
  return kind === "html" || kind === "audio" || kind === "video" || kind === "image" || kind === "model";
}

function rememberUrl(file: File): string {
  const url = URL.createObjectURL(file);
  objectUrls.push(url);
  return url;
}

function revokeObjectUrls() {
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls.length = 0;
}

function labelFor(kind: LocationKind): string {
  if (kind === "drive") return "External drive";
  if (kind === "network") return "Network share";
  return "Folder";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open saved folders."));
  });
}

async function saveHandle(stored: StoredHandle): Promise<void> {
  const db = await openDb();
  await requestAsPromise(db.transaction(STORE, "readwrite").objectStore(STORE).put(stored));
  db.close();
}

async function listHandles(): Promise<StoredHandle[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDb();
  const rows = await requestAsPromise<StoredHandle[]>(db.transaction(STORE, "readonly").objectStore(STORE).getAll());
  db.close();
  return rows;
}

function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Saved folder request failed."));
  });
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
  }
}
