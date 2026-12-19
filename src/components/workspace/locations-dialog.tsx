"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  browserPickerAvailable,
  pickBrowserLocation,
  reconnectBrowserLocation,
  removeBrowserLocation,
} from "@/lib/browser-library";
import type { DetectedVolume, LocationKind, WorkspaceLocation } from "@/lib/types";

const KINDS: { id: LocationKind; title: string; hint: string; placeholder: string }[] = [
  {
    id: "folder",
    title: "Folder",
    hint: "A project folder on this computer, such as Documents or a work directory.",
    placeholder: "/Users/you/Projects",
  },
  {
    id: "drive",
    title: "External drive",
    hint: "Plug the SSD in, then choose it or enter its mounted path, such as /Volumes/Studio SSD.",
    placeholder: "/Volumes/Studio SSD",
  },
  {
    id: "network",
    title: "Network",
    hint: "Mount the share first. Then choose it, or enter smb://server/share or the mounted path.",
    placeholder: "smb://nas.local/Projects",
  },
];

export function LocationsDialog({
  open,
  onOpenChange,
  locations,
  serverScan,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locations: WorkspaceLocation[];
  serverScan: boolean;
  onChanged: () => Promise<void>;
}) {
  const [kind, setKind] = useState<LocationKind>("folder");
  const [pathValue, setPathValue] = useState("");
  const [nameValue, setNameValue] = useState("");
  const [volumes, setVolumes] = useState<DetectedVolume[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = KINDS.find((item) => item.id === kind) ?? KINDS[0];

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/locations")
      .then(async (res) => {
        if (!res.ok) throw new Error("Locations could not be loaded.");
        return (await res.json()) as { volumes: DetectedVolume[] };
      })
      .then((payload) => {
        if (alive) setVolumes(payload.volumes ?? []);
      })
      .catch(() => {
        if (alive) setVolumes([]);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  async function addPath(nextPath = pathValue, nextKind = kind, nextName = nameValue) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/locations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: nextKind, path: nextPath, name: nextName }),
    });
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (!res.ok) {
      setError(payload?.error ?? "That location could not be added.");
      return;
    }
    setPathValue("");
    setNameValue("");
    await onChanged();
  }

  async function addFromBrowser() {
    setBusy(true);
    setError(null);
    try {
      await pickBrowserLocation(kind);
      await onChanged();
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setBusy(false);
        return;
      }
      setError(err instanceof Error ? err.message : "The folder could not be opened.");
    }
    setBusy(false);
  }

  async function remove(location: WorkspaceLocation) {
    setBusy(true);
    setError(null);
    try {
      if (location.source === "browser") {
        await removeBrowserLocation(location.id);
      } else if (location.source === "server") {
        const res = await fetch("/api/locations", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: location.id }),
        });
        if (!res.ok) throw new Error("That location could not be removed.");
      }
      await onChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "That location could not be removed.");
    }
    setBusy(false);
  }

  async function reconnect(location: WorkspaceLocation) {
    setBusy(true);
    setError(null);
    try {
      await reconnectBrowserLocation(location.id);
      await onChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "That folder could not be reconnected.");
    }
    setBusy(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[86vh] overflow-y-auto border-white/10 bg-[#0b1220] text-white sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Locations</DialogTitle>
          <DialogDescription className="text-white/60">
            Add the folders, external drives, and network shares Oversight should map. If a drive is unplugged, its projects stay in the room until it comes back. Secret-looking files stay hidden.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-3">
          {KINDS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setKind(item.id)}
              className={`rounded-xl border px-3 py-2 text-left text-sm ${
                kind === item.id ? "border-cyan-300/70 bg-cyan-300/10 text-cyan-100" : "border-white/10 bg-white/5 text-white/75"
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>

        <p className="text-sm text-white/65">{selected.hint}</p>

        <div className="flex flex-col gap-2">
          <Button type="button" onClick={() => void addFromBrowser()} disabled={busy || !browserPickerAvailable()}>
            Choose {selected.title.toLowerCase()} in this browser
          </Button>
          {!browserPickerAvailable() ? (
            <p className="text-xs text-white/45">This browser has no folder picker. Chrome can choose a folder here.</p>
          ) : null}
        </div>

        {serverScan ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void addPath();
            }}
          >
            <Input
              value={nameValue}
              onChange={(event) => setNameValue(event.target.value)}
              placeholder="Name, optional"
              className="border-white/15 bg-white/5 text-white"
            />
            <Input
              value={pathValue}
              onChange={(event) => setPathValue(event.target.value)}
              placeholder={selected.placeholder}
              className="border-white/15 bg-white/5 text-white"
            />
            <Button type="submit" variant="outline" disabled={busy || pathValue.trim() === ""}>
              Add path on this computer
            </Button>
          </form>
        ) : (
          <p className="text-xs text-white/50">
            This hosted Oversight cannot read your disks directly. Choose the folder, drive, or mounted share in the browser.
          </p>
        )}

        {volumes.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-[0.2em] text-white/40">Found on this computer</p>
            <div className="flex flex-wrap gap-2">
              {volumes.map((volume) => (
                <Button
                  key={volume.path}
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void addPath(volume.path, volume.kind === "drive" ? "drive" : kind, volume.name)}
                >
                  {volume.name}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-2">
          <p className="text-xs uppercase tracking-[0.2em] text-white/40">In this room</p>
          {locations.length === 0 ? (
            <p className="text-sm text-white/55">No locations yet. Add one to replace the sample room.</p>
          ) : (
            <ul className="space-y-2">
              {locations.map((location) => (
                <li key={location.id} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm">{location.name}</p>
                      <p className="text-xs text-white/45">
                        {location.kind} · {location.status}
                        {location.detail ? ` · ${location.detail}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {location.status === "permission" ? (
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void reconnect(location)}>
                          Reconnect
                        </Button>
                      ) : null}
                      {location.source !== "builtin" ? (
                        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void remove(location)}>
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
