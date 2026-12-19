"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GameStage } from "@/components/workspace/game-stage";
import { LocationsDialog } from "@/components/workspace/locations-dialog";
import { ModelStage } from "@/components/workspace/model-stage";
import { MusicStage } from "@/components/workspace/music-stage";
import { SpatialRoom } from "@/components/workspace/spatial-room";
import { VideoStage } from "@/components/workspace/video-stage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { scanBrowserLibrary } from "@/lib/browser-library";
import { previewUrl } from "@/lib/preview-url";
import { freshCounts, recencyLabel, recencyOf, sortByRecency } from "@/lib/recency";
import { browserPlayable, relatedProjects } from "@/lib/relations";
import { fileKeyFor, withSuggestions } from "@/lib/suggest";
import type { PreviewFile, Project, ProjectKind, ProjectStatus, WorkspaceLocation, WorkspacePayload } from "@/lib/types";

const KINDS: { id: "all" | ProjectKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "game", label: "Games" },
  { id: "music", label: "Music" },
  { id: "model3d", label: "3D" },
  { id: "video", label: "Video" },
  { id: "tool", label: "Tools" },
  { id: "docs", label: "Docs" },
  { id: "loose", label: "Loose" },
];

const KIND_TONE: Record<ProjectKind, string> = {
  game: "text-cyan-300",
  music: "text-fuchsia-300",
  model3d: "text-amber-300",
  video: "text-rose-300",
  tool: "text-emerald-300",
  docs: "text-sky-200",
  loose: "text-white/70",
};

export function WorkspaceApp() {
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | ProjectKind>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const loadSeq = useRef(0);
  const [whyDraft, setWhyDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState<ProjectStatus>("active");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState(false);
  const [locationsOpen, setLocationsOpen] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [inboxSeen, setInboxSeen] = useState<string[]>(readInboxSeen);
  const [homeBusy, setHomeBusy] = useState<string | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);

  async function loadWorkspace() {
    const seq = ++loadSeq.current;
    const res = await fetch("/api/workspace");
    if (!res.ok) throw new Error("Oversight could not load the project map.");
    const payload = (await res.json()) as WorkspacePayload;
    const browser = await scanBrowserLibrary().catch(() => ({ locations: [], projects: [], loose: [] }));
    if (seq !== loadSeq.current) return;
    const merged = mergeBrowser(payload, browser);
    setData(merged);
    setError(null);
    const keep = selectedIdRef.current;
    const current = merged.projects.find((project) => project.id === keep) ?? merged.projects[0] ?? null;
    const nextId = current?.id ?? null;
    if (nextId !== keep) {
      selectedIdRef.current = nextId;
      setSelectedId(nextId);
      if (current) {
        setWhyDraft(current.whyHere);
        setStatusDraft(current.status);
      }
    }
  }

  useEffect(() => {
    let alive = true;
    void loadWorkspace().catch((err: unknown) => {
      if (!alive) return;
      setError(err instanceof Error ? err.message : "Oversight could not load.");
    });
    return () => {
      alive = false;
    };
  }, []);

  const refreshRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    refreshRef.current = () => {
      if (document.visibilityState !== "visible") return;
      void loadWorkspace().catch(() => undefined);
    };
  });

  useEffect(() => {
    const refresh = () => refreshRef.current();
    const timer = window.setInterval(refresh, 8000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const selected = data?.projects.find((project) => project.id === selectedId) ?? null;
  const fresh = data ? freshCounts(data.projects) : { today: 0, week: 0 };

  function selectProject(project: Project) {
    selectedIdRef.current = project.id;
    setSelectedId(project.id);
    setWhyDraft(project.whyHere);
    setStatusDraft(project.status);
    setSaveError(null);
    setSaveOk(false);
    setRevealError(null);
    setOpenError(null);
  }

  function projectsFor(nextKind: "all" | ProjectKind, nextQuery: string) {
    if (!data) return [];
    return sortByRecency(
      data.projects.filter((project) => {
        const kindOk = nextKind === "all" || nextKind === "loose" ? nextKind !== "loose" : project.kind === nextKind;
        const hay = `${project.name} ${project.purpose} ${project.whyHere} ${project.location}`.toLowerCase();
        return kindOk && hay.includes(nextQuery.toLowerCase());
      }),
    );
  }

  function keepSelectionVisible(nextKind: "all" | ProjectKind, nextQuery: string) {
    const nextVisible = projectsFor(nextKind, nextQuery);
    if (nextVisible.some((project) => project.id === selectedId)) return;
    const first = nextVisible[0];
    if (first) selectProject(first);
    else {
      selectedIdRef.current = null;
      setSelectedId(null);
    }
  }

  const visible = useMemo(() => {
    if (!data) return [];
    return sortByRecency(
      data.projects.filter((project) => {
        const kindOk = kind === "all" || kind === "loose" ? kind !== "loose" : project.kind === kind;
        const hay = `${project.name} ${project.purpose} ${project.whyHere} ${project.location}`.toLowerCase();
        return kindOk && hay.includes(query.toLowerCase());
      }),
    );
  }, [data, kind, query]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      if (visible.length === 0) return;
      const index = Math.max(0, visible.findIndex((project) => project.id === selectedId));
      const next = event.key === "ArrowRight" ? (index + 1) % visible.length : (index - 1 + visible.length) % visible.length;
      selectProject(visible[next]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, visible]);

  async function saveNote() {
    if (!selected) return;
    setSaving(true);
    setSaveError(null);
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: selected.id, why: whyDraft, status: statusDraft }),
    });
    setSaving(false);
    if (!res.ok) {
      setSaveError("The note could not be saved.");
      setSaveOk(false);
      return;
    }
    setSaveOk(true);
    setData((current) => {
      if (!current) return current;
      return {
        ...current,
        projects: current.projects.map((project) =>
          project.id === selected.id ? { ...project, whyHere: whyDraft, status: statusDraft } : project,
        ),
      };
    });
  }

  async function revealSelected() {
    if (!selected?.folderPath) return;
    setRevealError(null);
    const res = await fetch("/api/reveal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: selected.folderPath }),
    });
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) setRevealError(payload?.error ?? "Finder could not open that folder.");
  }

  async function continueSelected(fileName: string | null) {
    if (!selected) return;
    const target = continuePath(selected, fileName);
    if (!target) return;
    setOpenError(null);
    const res = await fetch("/api/open", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: target }),
    });
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) setOpenError(payload?.error ?? "That project could not be opened.");
  }

  async function confirmHome(file: PreviewFile) {
    if (!file.suggestion) return;
    const key = fileKeyFor(file);
    setHomeBusy(key);
    setHomeError(null);
    const res = await fetch("/api/loose-home", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fileKey: key,
        projectId: file.suggestion.projectId,
        projectName: file.suggestion.projectName,
      }),
    });
    setHomeBusy(null);
    if (!res.ok) {
      setHomeError("That home could not be saved.");
      return;
    }
    setData((current) => {
      if (!current) return current;
      return {
        ...current,
        loose: current.loose.map((item) =>
          fileKeyFor(item) === key
            ? {
                ...item,
                suggestion: null,
                filedWith: { projectId: file.suggestion!.projectId, projectName: file.suggestion!.projectName },
              }
            : item,
        ),
      };
    });
  }

  if (error) {
    return (
      <main className="deck-shell grid min-h-screen place-items-center p-6">
        <div className="deck-panel max-w-md p-6">
          <p className="text-sm uppercase tracking-[0.3em] text-cyan-300">Oversight</p>
          <h1 className="mt-3 text-2xl">The workspace did not load</h1>
          <p className="mt-2 text-white/65">{error}</p>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="deck-shell grid min-h-screen place-items-center p-6">
        <div className="text-center">
          <p className="text-sm uppercase tracking-[0.4em] text-cyan-300">Oversight</p>
          <p className="mt-3 text-white/70">Opening the room…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="deck-shell relative min-h-screen overflow-x-hidden text-white lg:h-dvh lg:overflow-hidden">
      <header className="relative z-10 flex flex-col gap-3 p-4 md:flex-row md:items-start md:justify-between md:p-5 lg:pointer-events-none">
        <div className="deck-hud pointer-events-auto rounded-2xl px-4 py-3">
          <p className="text-[11px] uppercase tracking-[0.45em] text-cyan-300">Oversight</p>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Walk the work</h1>
          <p className="mt-1 max-w-md text-xs text-white/55">
            {data.mode === "local"
              ? `Live locations: ${data.roots.join(", ") || "chosen in this browser"}. The room refreshes when files or drives change.`
              : "Sample room. Add a folder, external drive, or network share to map your own work."}
          </p>
          <p className="mt-1 text-xs text-cyan-100/80">
            {fresh.today} today · {fresh.week} this week, at the front of the room.
          </p>
          <p className="mt-1 text-xs text-white/55">
            {inboxToday(data.loose)} new in the inbox today · {unseenInbox(data.loose, inboxSeen)} not opened yet.
          </p>
          <Button type="button" size="sm" className="mt-3" onClick={() => setLocationsOpen(true)}>
            Locations
          </Button>
        </div>
        <div className="deck-hud pointer-events-auto flex w-full flex-col gap-2 rounded-2xl p-3 md:w-80">
          <Input
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              keepSelectionVisible(kind, next);
            }}
            placeholder="Search games, masters, models…"
            className="border-white/15 bg-white/5 text-white"
          />
          <p className="text-[11px] text-white/45">Click a plate, drag to look around, scroll to zoom, or use the arrow keys.</p>
        </div>
      </header>

      <nav className="relative z-10 flex gap-2 overflow-x-auto px-4 pb-3 md:px-5 lg:pointer-events-none">
        {KINDS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setKind(item.id);
              keepSelectionVisible(item.id, query);
              if (item.id === "loose" && data) {
                const keys = data.loose.map((file) => fileKeyFor(file));
                setInboxSeen(keys);
                window.localStorage.setItem("oversight-inbox-seen", JSON.stringify(keys));
              }
            }}
            className={`deck-chip pointer-events-auto shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-sm transition ${
              kind === item.id
                ? "border-cyan-300/60 bg-cyan-300/15 text-cyan-100"
                : "border-white/10 bg-black/30 text-white/70 hover:border-white/25"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

        {kind === "loose" ? null : (
        <div className="relative z-0 mx-4 h-[46vh] overflow-hidden rounded-2xl border border-white/10 lg:absolute lg:inset-y-0 lg:left-0 lg:right-[420px] lg:mx-0 lg:h-auto lg:rounded-none lg:border-0">
          <SpatialRoom projects={visible} selectedId={selectedId} rootPaths={data.rootPaths} onSelect={(id) => {
            const project = visible.find((item) => item.id === id);
            if (project) selectProject(project);
          }} />
        </div>
      )}

      <div className="relative z-10 grid min-w-0 gap-4 px-4 pb-4 pt-4 lg:pointer-events-none lg:grid-cols-[minmax(0,1fr)_minmax(280px,400px)] lg:px-5">
        <section className="pointer-events-none min-h-0 min-w-0 lg:min-h-[58vh]">
          {kind === "loose" ? (
            <div className="pointer-events-auto">
              <LooseList
                files={sortInbox(data.loose)}
                busyKey={homeBusy}
                error={homeError}
                onConfirm={(file) => void confirmHome(file)}
              />
            </div>
          ) : visible.length === 0 ? (
            <div className="deck-hud pointer-events-auto rounded-2xl p-6 text-white/60">
              {data.projects.length === 0
                ? "This room is empty. Add a folder, drive, or network share to place projects here."
                : "No projects match that filter."}
            </div>
          ) : (
            <div className="flex h-full flex-col justify-end">
              <div className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 lg:fixed lg:bottom-4 lg:left-4 lg:right-[440px] lg:z-20">
                {visible.map((project) => {
                  const badge = recencyLabel(recencyOf(project.updated));
                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => selectProject(project)}
                      className={`deck-hud deck-chip shrink-0 whitespace-nowrap rounded-full px-3 py-2 text-left text-xs ${
                        selectedId === project.id ? "border-cyan-300/70 text-cyan-100" : "text-white/70"
                      }`}
                    >
                      {project.name}
                      {badge ? ` · ${badge}` : ""}
                      {project.availability === "offline" ? " · not connected" : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <aside className="deck-hud pointer-events-auto flex max-h-[70vh] w-full min-w-0 max-w-full flex-col gap-4 overflow-x-hidden overflow-y-auto rounded-2xl p-4 lg:max-h-[74vh]">
          {kind === "loose" ? (
            <p className="text-white/70">
              Loose files are the inbox. Oversight can suggest a project. You confirm, and the file stays where it is.
            </p>
          ) : selected ? (
            <QuickLook
              key={selected.id}
              project={selected}
              rootPaths={data.rootPaths}
              canReveal={data.canReveal}
              whyDraft={whyDraft}
              statusDraft={statusDraft}
              saving={saving}
              saveError={saveError}
              saveOk={saveOk}
              revealError={revealError}
              openError={openError}
              related={relatedProjects(selected, data.projects)}
              onWhy={(value) => {
                setWhyDraft(value);
                setSaveOk(false);
              }}
              onStatus={setStatusDraft}
              onSave={() => void saveNote()}
              onReveal={() => void revealSelected()}
              onContinue={(fileName) => void continueSelected(fileName)}
              onOpenRelated={(project) => selectProject(project)}
            />
          ) : (
            <p className="text-white/60">Pick an object in the room to open Quick Look.</p>
          )}
        </aside>
      </div>

      <LocationsDialog
        open={locationsOpen}
        onOpenChange={setLocationsOpen}
        locations={data.locations}
        serverScan={data.serverScan}
        onChanged={async () => {
          await loadWorkspace();
        }}
      />
    </main>
  );
}

function readInboxSeen(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = JSON.parse(window.localStorage.getItem("oversight-inbox-seen") ?? "[]") as unknown;
    if (!Array.isArray(stored)) return [];
    return stored.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function todayStamp(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function inboxToday(files: PreviewFile[]): number {
  const today = todayStamp();
  return files.filter((file) => file.updated === today).length;
}

function unseenInbox(files: PreviewFile[], seen: string[]): number {
  const known = new Set(seen);
  return files.filter((file) => !known.has(fileKeyFor(file))).length;
}

function sortInbox(files: PreviewFile[]): PreviewFile[] {
  return [...files].sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? "") || a.name.localeCompare(b.name));
}

function continuePath(project: Project, fileName: string | null): string | null {
  const chosen = project.files.find((file) => file.name === fileName);
  if (chosen?.localPath) return chosen.localPath;
  const launch = project.files.find((file) => /(^|\/)index\.html?$/i.test(file.name) || /\.(logicx|flp|als)$/i.test(file.name));
  return launch?.localPath ?? project.folderPath ?? null;
}

function mergeBrowser(
  payload: WorkspacePayload,
  browser: { locations: WorkspaceLocation[]; projects: Project[]; loose: PreviewFile[] },
): WorkspacePayload {
  const homes = new Map(
    payload.loose
      .filter((file) => file.filedWith && file.fileKey)
      .map((file) => [file.fileKey as string, file.filedWith!]),
  );
  const base =
    browser.locations.length === 0
      ? { ...payload, locations: payload.locations ?? [] }
      : {
          ...payload,
          mode: "local" as const,
          roots: [...payload.roots, ...browser.locations.filter((location) => location.status === "ready").map((location) => location.name)],
          projects: [...(payload.mode === "local" ? payload.projects : []), ...browser.projects],
          loose: [...(payload.mode === "local" ? payload.loose : []), ...browser.loose].slice(0, 60),
          locations: [...(payload.locations ?? []), ...browser.locations],
        };

  const projects = sortByRecency(base.projects);
  const loose = withSuggestions(
    base.loose.map((file) => {
      const key = fileKeyFor(file);
      return { ...file, fileKey: key, filedWith: file.filedWith ?? homes.get(key) ?? null };
    }),
    projects,
  );
  return { ...base, projects, loose, canReveal: payload.canReveal ?? false };
}

function LooseList({
  files,
  busyKey,
  error,
  onConfirm,
}: {
  files: PreviewFile[];
  busyKey: string | null;
  error: string | null;
  onConfirm: (file: PreviewFile) => void;
}) {
  if (files.length === 0) {
    return <div className="deck-hud rounded-2xl p-8 text-white/60">No loose files in the inbox.</div>;
  }
  return (
    <div className="deck-hud divide-y divide-white/10 rounded-2xl">
      {error ? <p className="p-4 text-sm text-rose-300">{error}</p> : null}
      {files.map((file) => {
        const key = fileKeyFor(file);
        return (
          <div key={key} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="font-medium">
                {file.name}
                {file.updated === todayStamp() ? <span className="ml-2 text-xs text-cyan-200">New today</span> : null}
              </p>
              <p className="text-sm text-white/55">{file.why}</p>
              {file.availability === "offline" ? (
                <p className="mt-1 text-xs text-amber-200">The drive is not connected. This is the last scan.</p>
              ) : null}
              {file.filedWith ? (
                <p className="mt-1 text-xs text-cyan-100">
                  Noted for {file.filedWith.projectName}. The file stays where it is.
                </p>
              ) : file.suggestion ? (
                <p className="mt-1 text-xs text-cyan-100/80">
                  Suggested home: {file.suggestion.projectName}, because {file.suggestion.reason}.
                </p>
              ) : (
                <p className="mt-1 text-xs text-white/40">No project name matches this file yet.</p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Badge variant="outline">{file.kind}</Badge>
              {file.suggestion && !file.filedWith ? (
                <Button type="button" size="sm" disabled={busyKey === key} onClick={() => onConfirm(file)}>
                  {busyKey === key ? "Saving…" : `Confirm ${file.suggestion.projectName}`}
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function QuickLook({
  project,
  rootPaths,
  canReveal,
  whyDraft,
  statusDraft,
  saving,
  saveError,
  saveOk,
  revealError,
  openError,
  related,
  onWhy,
  onStatus,
  onSave,
  onReveal,
  onContinue,
  onOpenRelated,
}: {
  project: Project;
  rootPaths: string[];
  canReveal: boolean;
  whyDraft: string;
  statusDraft: ProjectStatus;
  saving: boolean;
  saveError: string | null;
  saveOk: boolean;
  revealError: string | null;
  openError: string | null;
  related: { project: Project; reason: string }[];
  onWhy: (value: string) => void;
  onStatus: (value: ProjectStatus) => void;
  onSave: () => void;
  onReveal: () => void;
  onContinue: (fileName: string | null) => void;
  onOpenRelated: (project: Project) => void;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const previewFile = project.files.find((file) => file.name === fileName) ?? project.files[0];
  const src = project.availability === "offline" ? null : previewUrl(previewFile, rootPaths) ?? previewFile?.previewUrl ?? null;
  const badge = recencyLabel(recencyOf(project.updated));
  const finderReady = canReveal && Boolean(project.folderPath) && project.availability !== "offline";
  const demo = project.source === "catalog";
  const playable = Boolean(previewFile && (demo || browserPlayable(previewFile.name, previewFile.kind) || previewFile.previewUrl));

  return (
    <>
      <div>
        <p className={`text-xs uppercase tracking-[0.3em] ${KIND_TONE[project.kind]}`}>{project.kind}</p>
        <h2 className="mt-2 text-2xl">{project.name}</h2>
        <p className="mt-2 text-sm text-white/70">{project.purpose}</p>
        <p className="mt-2 text-xs text-white/40">{project.location}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {badge ? <Badge variant="outline">{badge}</Badge> : null}
          {project.availability === "offline" ? <Badge variant="outline">Drive not connected</Badge> : null}
        </div>
      </div>

      {project.availability === "offline" ? (
        <p className="rounded-xl border border-amber-200/30 bg-amber-200/10 p-3 text-sm text-amber-100">
          {project.offlineReason ?? "This drive is not connected."} The project stays in the room from the last scan.
        </p>
      ) : null}

      <div className="min-h-52 overflow-hidden">
        {previewFile?.kind === "html" && (demo || src) ? (
          <div>
            <GameStage title={previewFile.name} src={src} />
            <p className="mt-2 text-xs text-white/55">{previewFile.name}: {previewFile.why}</p>
          </div>
        ) : null}
        {previewFile?.kind === "audio" && (demo || src) ? (
          <MusicStage title={previewFile.name} src={src} demo={demo} />
        ) : null}
        {previewFile?.kind === "video" && (demo || src) ? <VideoStage title={previewFile.name} src={src} /> : null}
        {previewFile?.kind === "model" && (demo || (src && /\.(glb|gltf)$/i.test(previewFile.name))) ? (
          <ModelStage title={previewFile.name} src={demo ? src : src} />
        ) : null}
        {previewFile?.kind === "image" && src ? (
          // Preview URLs are local blob or same-origin routes, so a plain image tag is the right fit.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={previewFile.name} className="max-h-64 w-full rounded-xl object-contain" />
        ) : null}
        {!previewFile || !playable || !["html", "audio", "video", "model", "image"].includes(previewFile.kind) || (previewFile.kind === "image" && !src) || (previewFile.kind === "model" && !demo && !(src && /\.(glb|gltf)$/i.test(previewFile.name))) || ((previewFile.kind === "html" || previewFile.kind === "video" || previewFile.kind === "audio") && !demo && !src) ? (
          <div className="grid min-h-40 place-items-center rounded-xl border border-white/10 bg-black/40 p-6 text-center text-sm text-white/60">
            {previewFile ? `${previewFile.name} is selected. ${previewFile.why} Continue opens it in the app that made it.` : "This project has no previewable file yet."}
          </div>
        ) : null}
      </div>

      {project.unfinished ? <p className="text-sm text-amber-200/90">{project.unfinished}</p> : null}

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={!finderReady} onClick={() => onContinue(fileName)}>
            Continue
          </Button>
          <Button type="button" variant="outline" disabled={!finderReady} onClick={onReveal}>
            Show in Finder
          </Button>
        </div>
        {openError ? <p className="text-sm text-rose-300">{openError}</p> : null}
        {!canReveal ? (
          <p className="text-xs text-white/45">Show in Finder works when Oversight is open as the Mac app on the computer that holds the files.</p>
        ) : project.availability === "offline" ? (
          <p className="text-xs text-white/45">Connect the drive again to open this folder in Finder.</p>
        ) : !project.folderPath ? (
          <p className="text-xs text-white/45">This sample project has no folder on disk yet.</p>
        ) : null}
        {revealError ? <p className="text-sm text-rose-300">{revealError}</p> : null}
      </div>

      {related.length > 0 ? (
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-white/40">Related work</p>
          <div className="mt-2 flex flex-col gap-2">
            {related.map((item) => (
              <button
                key={item.project.id}
                type="button"
                onClick={() => onOpenRelated(item.project)}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-left"
              >
                <span className="text-sm">{item.project.name}</span>
                <p className="text-xs text-white/50">{item.reason}</p>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-2">
        <p className="text-xs uppercase tracking-[0.25em] text-white/40">Why it is here</p>
        <Textarea value={whyDraft} onChange={(event) => onWhy(event.target.value)} className="min-h-20 border-white/15 bg-white/5 text-white" />
        <div className="flex flex-wrap gap-2">
          {(["active", "prototype", "paused", "archive"] as ProjectStatus[]).map((status) => (
            <Button key={status} type="button" size="sm" variant={statusDraft === status ? "default" : "outline"} onClick={() => onStatus(status)}>
              {status}
            </Button>
          ))}
        </div>
        <Button type="button" onClick={onSave} disabled={saving}>
          {saving ? "Saving…" : "Save note"}
        </Button>
        {saveError ? <p className="text-sm text-rose-300">{saveError}</p> : null}
        {saveOk ? <p className="text-sm text-cyan-200">Note saved.</p> : null}
      </div>

      <div>
        <p className="text-xs uppercase tracking-[0.25em] text-white/40">Files and why they sit here</p>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {project.files.map((file) => (
            <button
              key={`strip-${file.name}`}
              type="button"
              onClick={() => setFileName(file.name)}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs ${
                (fileName ?? project.files[0]?.name) === file.name ? "border-cyan-300/70 text-cyan-100" : "border-white/10 text-white/65"
              }`}
            >
              {file.name}
            </button>
          ))}
        </div>
        <ul className="mt-2 space-y-2">
          {project.files.map((file) => (
            <li key={file.name}>
              <button
                type="button"
                onClick={() => setFileName(file.name)}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm">{file.name}</span>
                  <span className="text-[11px] uppercase tracking-wider text-white/40">{file.kind}</span>
                </div>
                <p className="text-xs text-white/50">{file.why}</p>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
