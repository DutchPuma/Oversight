"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GameStage } from "@/components/workspace/game-stage";
import { ModelStage } from "@/components/workspace/model-stage";
import { MusicStage } from "@/components/workspace/music-stage";
import { VideoStage } from "@/components/workspace/video-stage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { previewUrl } from "@/lib/preview-url";
import type { PreviewFile, Project, ProjectKind, ProjectStatus, WorkspacePayload } from "@/lib/types";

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
  const [whyDraft, setWhyDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState<ProjectStatus>("active");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState(false);
  const lookRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/workspace")
      .then(async (res) => {
        if (!res.ok) throw new Error("Deck could not load the project map.");
        return (await res.json()) as WorkspacePayload;
      })
      .then((payload) => {
        if (!alive) return;
        setData(payload);
        const first = payload.projects[0];
        setSelectedId(first?.id ?? null);
        if (first) {
          setWhyDraft(first.whyHere);
          setStatusDraft(first.status);
        }
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "Deck could not load.");
      });
    return () => {
      alive = false;
    };
  }, []);

  const selected = data?.projects.find((project) => project.id === selectedId) ?? null;

  function selectProject(project: Project, scrollToLook = true) {
    setSelectedId(project.id);
    setWhyDraft(project.whyHere);
    setStatusDraft(project.status);
    setSaveError(null);
    setSaveOk(false);
    if (scrollToLook && window.innerWidth < 1024) {
      lookRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function projectsFor(nextKind: "all" | ProjectKind, nextQuery: string) {
    if (!data) return [];
    return data.projects.filter((project) => {
      const kindOk = nextKind === "all" || nextKind === "loose" ? nextKind !== "loose" : project.kind === nextKind;
      const hay = `${project.name} ${project.purpose} ${project.whyHere} ${project.location}`.toLowerCase();
      return kindOk && hay.includes(nextQuery.toLowerCase());
    });
  }

  function keepSelectionVisible(nextKind: "all" | ProjectKind, nextQuery: string) {
    const nextVisible = projectsFor(nextKind, nextQuery);
    if (nextVisible.some((project) => project.id === selectedId)) return;
    const first = nextVisible[0];
    if (first) selectProject(first, false);
    else setSelectedId(null);
  }

  const visible = useMemo(() => {
    if (!data) return [];
    return data.projects.filter((project) => {
      const kindOk = kind === "all" || kind === "loose" ? kind !== "loose" : project.kind === kind;
      const hay = `${project.name} ${project.purpose} ${project.whyHere} ${project.location}`.toLowerCase();
      return kindOk && hay.includes(query.toLowerCase());
    });
  }, [data, kind, query]);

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

  if (error) {
    return (
      <main className="deck-shell grid min-h-screen place-items-center p-6">
        <div className="deck-panel max-w-md p-6">
          <p className="text-sm uppercase tracking-[0.3em] text-cyan-300">Deck</p>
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
          <p className="text-sm uppercase tracking-[0.4em] text-cyan-300">Deck</p>
          <p className="mt-3 text-white/70">Reading the project map…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="deck-shell min-h-screen text-white">
      <header className="flex flex-col gap-4 border-b border-white/10 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.45em] text-cyan-300">Project deck</p>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">See the work, not the folders</h1>
        </div>
        <div className="flex flex-col gap-2 md:items-end">
          <Input
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              keepSelectionVisible(kind, next);
            }}
            placeholder="Search games, masters, models…"
            className="w-full border-white/15 bg-white/5 text-white md:w-80"
          />
          <p className="text-xs text-white/50">
            {data.mode === "local"
              ? `Live folders: ${data.roots.join(", ")}`
              : "Catalog mode: project map from your Mac. Real file playback starts when Deck runs where the files live."}
          </p>
        </div>
      </header>

      <div className="grid gap-4 p-4 lg:grid-cols-[180px_minmax(0,1fr)_minmax(320px,420px)] lg:p-6">
        <nav className="flex gap-2 overflow-x-auto lg:flex-col">
          {KINDS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setKind(item.id);
                keepSelectionVisible(item.id, query);
              }}
              className={`rounded-full border px-3 py-2 text-left text-sm transition ${
                kind === item.id
                  ? "border-cyan-300/60 bg-cyan-300/15 text-cyan-100"
                  : "border-white/10 bg-white/5 text-white/70 hover:border-white/25"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <section className="min-h-[50vh]">
          {kind === "loose" ? (
            <LooseList files={data.loose} />
          ) : visible.length === 0 ? (
            <div className="deck-panel p-8 text-white/60">No projects match that filter.</div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {visible.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => selectProject(project)}
                  className={`deck-card p-4 text-left ${selectedId === project.id ? "deck-card-active" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs uppercase tracking-[0.25em] ${KIND_TONE[project.kind]}`}>{project.kind}</span>
                    <Badge variant="outline">{project.status}</Badge>
                  </div>
                  <h2 className="mt-3 text-xl font-medium">{project.name}</h2>
                  <p className="mt-2 line-clamp-2 text-sm text-white/65">{project.purpose}</p>
                  <p className="mt-4 text-xs text-white/40">{project.location}</p>
                </button>
              ))}
            </div>
          )}
        </section>

        <aside ref={lookRef} className="deck-panel flex min-h-[60vh] flex-col gap-4 p-4">
          {kind === "loose" ? (
            <p className="text-white/70">Loose files are the inbox. Each row says what the file is and why it is still unfiled.</p>
          ) : selected ? (
            <QuickLook
              project={selected}
              rootPaths={data.rootPaths}
              whyDraft={whyDraft}
              statusDraft={statusDraft}
              saving={saving}
              saveError={saveError}
              saveOk={saveOk}
              onWhy={(value) => {
                setWhyDraft(value);
                setSaveOk(false);
              }}
              onStatus={setStatusDraft}
              onSave={() => void saveNote()}
            />
          ) : (
            <p className="text-white/60">Pick a project to open Quick Look.</p>
          )}
        </aside>
      </div>
    </main>
  );
}

function LooseList({ files }: { files: PreviewFile[] }) {
  if (files.length === 0) {
    return <div className="deck-panel p-8 text-white/60">No loose files in the inbox.</div>;
  }
  return (
    <div className="deck-panel divide-y divide-white/10">
      {files.map((file) => (
        <div key={file.name} className="flex flex-col gap-1 p-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-medium">{file.name}</p>
            <p className="text-sm text-white/55">{file.why}</p>
          </div>
          <Badge variant="outline">{file.kind}</Badge>
        </div>
      ))}
    </div>
  );
}

function QuickLook({
  project,
  rootPaths,
  whyDraft,
  statusDraft,
  saving,
  saveError,
  saveOk,
  onWhy,
  onStatus,
  onSave,
}: {
  project: Project;
  rootPaths: string[];
  whyDraft: string;
  statusDraft: ProjectStatus;
  saving: boolean;
  saveError: string | null;
  saveOk: boolean;
  onWhy: (value: string) => void;
  onStatus: (value: ProjectStatus) => void;
  onSave: () => void;
}) {
  const previewFile = project.files.find((file) => file.localPath && ["html", "audio", "video", "model", "image"].includes(file.kind));
  const src = previewUrl(previewFile?.localPath, rootPaths);

  return (
    <>
      <div>
        <p className={`text-xs uppercase tracking-[0.3em] ${KIND_TONE[project.kind]}`}>{project.kind}</p>
        <h2 className="mt-2 text-2xl">{project.name}</h2>
        <p className="mt-2 text-sm text-white/70">{project.purpose}</p>
      </div>

      <div className="min-h-64 flex-1">
        {project.kind === "game" ? <GameStage title={project.name} src={previewFile?.kind === "html" ? src : null} /> : null}
        {project.kind === "music" ? <MusicStage title={project.name} src={previewFile?.kind === "audio" ? src : null} /> : null}
        {project.kind === "video" ? <VideoStage title={project.name} src={previewFile?.kind === "video" ? src : null} /> : null}
        {project.kind === "model3d" ? <ModelStage title={project.name} src={previewFile?.kind === "model" ? src : null} /> : null}
        {project.kind === "tool" || project.kind === "docs" || project.kind === "loose" ? (
          <div className="grid h-full place-items-center rounded-xl border border-white/10 bg-black/40 p-6 text-center text-sm text-white/60">
            This one is a tool or note. Quick Look shows why it exists and which files belong to it.
          </div>
        ) : null}
      </div>

      {project.unfinished ? <p className="text-sm text-amber-200/90">{project.unfinished}</p> : null}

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
        <ul className="mt-2 space-y-2">
          {project.files.map((file) => (
            <li key={file.name} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm">{file.name}</span>
                <span className="text-[11px] uppercase tracking-wider text-white/40">{file.kind}</span>
              </div>
              <p className="text-xs text-white/50">{file.why}</p>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
