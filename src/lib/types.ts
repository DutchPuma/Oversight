export type ProjectKind = "game" | "music" | "model3d" | "video" | "tool" | "docs" | "loose";
export type ProjectStatus = "active" | "prototype" | "paused" | "archive";
export type LocationKind = "folder" | "drive" | "network";
export type LocationStatus = "ready" | "missing" | "permission" | "unreachable";
export type ProjectAvailability = "ready" | "offline";
export type Recency = "today" | "week" | "older";

export type HomeSuggestion = {
  projectId: string;
  projectName: string;
  reason: string;
};

export type FiledHome = {
  projectId: string;
  projectName: string;
};

export type PreviewFile = {
  name: string;
  kind: "html" | "audio" | "video" | "image" | "model" | "doc" | "archive" | "other";
  why: string;
  localPath?: string;
  previewUrl?: string;
  updated?: string;
  fileKey?: string;
  availability?: ProjectAvailability;
  suggestion?: HomeSuggestion | null;
  filedWith?: FiledHome | null;
};

export type Project = {
  id: string;
  name: string;
  kind: ProjectKind;
  purpose: string;
  whyHere: string;
  status: ProjectStatus;
  location: string;
  updated: string;
  unfinished?: string;
  files: PreviewFile[];
  source: "catalog" | "scan";
  availability?: ProjectAvailability;
  offlineReason?: string;
  folderPath?: string;
  rootPath?: string;
};

export type WorkspaceLocation = {
  id: string;
  name: string;
  kind: LocationKind;
  source: "server" | "browser" | "builtin";
  path?: string;
  status: LocationStatus;
  detail?: string;
};

export type DetectedVolume = {
  name: string;
  path: string;
  kind: LocationKind;
};

export type WorkspacePayload = {
  mode: "catalog" | "local";
  roots: string[];
  rootPaths: string[];
  projects: Project[];
  loose: PreviewFile[];
  scannedAt: string;
  locations: WorkspaceLocation[];
  serverScan: boolean;
  canReveal: boolean;
};
