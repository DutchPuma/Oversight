export type ProjectKind = "game" | "music" | "model3d" | "video" | "tool" | "docs" | "loose";
export type ProjectStatus = "active" | "prototype" | "paused" | "archive";

export type PreviewFile = {
  name: string;
  kind: "html" | "audio" | "video" | "image" | "model" | "doc" | "archive" | "other";
  why: string;
  localPath?: string;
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
};

export type WorkspacePayload = {
  mode: "catalog" | "local";
  roots: string[];
  rootPaths: string[];
  projects: Project[];
  loose: PreviewFile[];
  scannedAt: string;
};
