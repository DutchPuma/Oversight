import { kindFromName, projectKindFromFiles, whyFor } from "@/lib/scan-shared";
import type { LocationKind, PreviewFile, Project, WorkspaceLocation } from "@/lib/types";

const DB_NAME = "deck-locations";
const STORE = "handles";
const SNAPSHOTS = "snapshots";

type StoredHandle = {
  id: string;
  name: string;
  kind: LocationKind;
  handle: FileSystemDirectoryHandle;
};

type StoredSnapshot = {
  id: string;
  projects: Project[];
  loose: PreviewFile[];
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
    throw new Error("This browser cannot open a folder picker. Use Chrome, or run Oversight on the computer that holds the files.");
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
  if (permission !== "granted") throw new Error("Oversight still needs permission to read that folder.");
}

export async function removeBrowserLocation(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE, SNAPSHOTS], "readwrite");
  await requestAsPromise(tx.objectStore(STORE).delete(id));
  await requestAsPromise(tx.objectStore(SNAPSHOTS).delete(id));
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
      const reason =
        stored.kind === "folder"
          ? "This folder needs permission again. Projects from the last scan stay in the room."
          : "This drive is not connected. Projects from the last scan stay in the room.";
      locations.push({
        id: stored.id,
        name: stored.name,
        kind: stored.kind,
        source: "browser",
        status: "permission",
        detail: reason,
      });
      const cached = await loadSnapshot(stored.id);
      if (cached) {
        projects.push(...cached.projects.map((project) => offlineProject(project, reason)));
        loose.push(...cached.loose.map((file) => offlineFile(file)));
      }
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

    const scannedProjects: Project[] = [];
    const scannedLoose: PreviewFile[] = [];
    await walkBrowserFolder(handle, stored, [], 0, scannedProjects, scannedLoose);

    await saveSnapshot({
      id: stored.id,
      projects: scannedProjects.map((project) => ({
        ...project,
        files: project.files.map((file) => ({ name: file.name, kind: file.kind, why: file.why, updated: file.updated })),
      })),
      loose: scannedLoose.map((file) => ({
        name: file.name,
        kind: file.kind,
        why: file.why,
        updated: file.updated,
        fileKey: file.fileKey,
      })),
    });
    projects.push(...scannedProjects);
    loose.push(...scannedLoose);
  }

  return { locations, projects: projects.slice(0, 120), loose: loose.slice(0, 60) };
}

const PROJECT_FILE = /\.(html?|wav|mp3|aiff?|flac|m4a|ogg|mp4|mov|webm|glb|gltf|fbx|blend|flp|logicx)$/i;
const PROJECT_MARKERS = new Set(["package.json", "index.html", "Cargo.toml", "project.json"]);

async function walkBrowserFolder(
  directory: DirectoryHandle,
  stored: StoredHandle,
  parts: string[],
  depth: number,
  projects: Project[],
  loose: PreviewFile[],
) {
  let count = 0;
  for await (const entry of directory.values()) {
    if (count >= 80 || projects.length >= 120) break;
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    count += 1;
    if (entry.kind === "directory") {
      const child = entry as DirectoryHandle;
      const files = await readChildren(child);
      const nested = await childDirectoryNames(child);
      const fileEntries = files.filter((file) => !nested.includes(file.name));
      const projectLike =
        fileEntries.some((file) => PROJECT_MARKERS.has(file.name) || PROJECT_FILE.test(file.name)) ||
        (nested.length === 0 && fileEntries.length > 0) ||
        (fileEntries.some((file) => file.kind !== "other") && nested.length <= 1);
      if (projectLike || depth + 1 >= 4 || nested.length === 0) {
        const kind = projectKindFromFiles(entry.name, files);
        const place = [stored.name, ...parts, entry.name].join(" / ");
        projects.push({
          id: `browser:${stored.id}:${place}`,
          name: entry.name,
          kind,
          purpose: `A ${kind} folder from ${stored.name}.`,
          whyHere: `This folder sits in ${place} and holds the files listed in Quick Look.`,
          status: "active",
          location: place,
          updated: newestDay(files) ?? dayFromMs(Date.now()),
          files: rankBrowserFiles(files).slice(0, 12),
          source: "scan",
          availability: "ready",
        });
      } else {
        await walkBrowserFolder(child, stored, [...parts, entry.name], depth + 1, projects, loose);
      }
    } else if (loose.length < 60) {
      const file = await (entry as FileSystemFileHandle).getFile();
      const kind = kindFromName(entry.name, false);
      loose.push({
        name: entry.name,
        kind,
        why: whyFor(kind, entry.name),
        previewUrl: previewable(kind) ? rememberUrl(file) : undefined,
        updated: dayFromMs(file.lastModified),
        fileKey: `browser:${stored.id}:${[...parts, entry.name].join("/")}`,
        availability: "ready",
      });
    }
  }
}

async function childDirectoryNames(directory: DirectoryHandle): Promise<string[]> {
  const names: string[] = [];
  for await (const child of directory.values()) {
    if (child.kind === "directory" && !child.name.startsWith(".")) names.push(child.name);
  }
  return names;
}

async function readChildren(directory: DirectoryHandle): Promise<PreviewFile[]> {
  const files: PreviewFile[] = [];
  for await (const child of directory.values()) {
    if (files.length >= 24) break;
    if (child.name.startsWith(".")) continue;
    const kind = kindFromName(child.name, child.kind === "directory");
    let preview: string | undefined;
    let updated: string | undefined;
    if (child.kind === "file") {
      const file = await (child as FileSystemFileHandle).getFile();
      updated = dayFromMs(file.lastModified);
      if (previewable(kind) && file.size <= 80 * 1024 * 1024) preview = rememberUrl(file);
    }
    files.push({
      name: child.name,
      kind,
      why: whyFor(kind, child.name),
      previewUrl: preview,
      updated,
    });
  }
  return files;
}

function offlineProject(project: Project, reason: string): Project {
  return {
    ...project,
    availability: "offline",
    offlineReason: reason,
    files: project.files.map((file) => ({ ...file, previewUrl: undefined, availability: "offline" })),
  };
}

function offlineFile(file: PreviewFile): PreviewFile {
  return {
    ...file,
    previewUrl: undefined,
    availability: "offline",
    why: `${file.why} The last scan is still listed because the drive is not connected.`,
  };
}

function newestDay(files: PreviewFile[]): string | null {
  const days = files.map((file) => file.updated).filter((day): day is string => Boolean(day));
  if (days.length === 0) return null;
  return days.sort().at(-1) ?? null;
}

function dayFromMs(value: number): string {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function rankBrowserFiles(files: PreviewFile[]): PreviewFile[] {
  const rank = (file: PreviewFile) => {
    if (file.kind === "html") return 0;
    if (file.kind === "audio") return 1;
    if (file.kind === "video") return 2;
    if (file.kind === "model") return 3;
    if (file.kind === "image") return 4;
    return 5;
  };
  return [...files].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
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
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(SNAPSHOTS)) db.createObjectStore(SNAPSHOTS, { keyPath: "id" });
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

async function saveSnapshot(snapshot: StoredSnapshot): Promise<void> {
  const db = await openDb();
  await requestAsPromise(db.transaction(SNAPSHOTS, "readwrite").objectStore(SNAPSHOTS).put(snapshot));
  db.close();
}

async function loadSnapshot(id: string): Promise<StoredSnapshot | null> {
  const db = await openDb();
  const row = await requestAsPromise<StoredSnapshot | undefined>(
    db.transaction(SNAPSHOTS, "readonly").objectStore(SNAPSHOTS).get(id),
  );
  db.close();
  return row ?? null;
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
