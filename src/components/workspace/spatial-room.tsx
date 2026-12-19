"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { previewUrl } from "@/lib/preview-url";
import { recencyLabel, recencyOf } from "@/lib/recency";
import type { Project, ProjectKind } from "@/lib/types";

const KIND_COLOR: Record<ProjectKind, string> = {
  game: "#5ce1ff",
  music: "#ff4fd8",
  model3d: "#ffb020",
  video: "#ff6b8a",
  tool: "#5dffb0",
  docs: "#9ad7ff",
  loose: "#d7e6ff",
};

type Slot = {
  id: string;
  group: THREE.Group;
  target: THREE.Vector3;
  label: CSS2DObject;
  project: Project;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  halo: THREE.Mesh;
  thumb: HTMLImageElement | HTMLVideoElement | null;
};

export function SpatialRoom({
  projects,
  selectedId,
  rootPaths,
  onSelect,
}: {
  projects: Project[];
  selectedId: string | null;
  rootPaths: string[];
  onSelect: (id: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const projectsRef = useRef(projects);
  const selectedRef = useRef(selectedId);
  const rootsRef = useRef(rootPaths);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    projectsRef.current = projects;
    selectedRef.current = selectedId;
    rootsRef.current = rootPaths;
    onSelectRef.current = onSelect;
  }, [projects, selectedId, rootPaths, onSelect]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const mountEl = mount;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#07090f");
    scene.fog = new THREE.FogExp2("#07090f", 0.028);

    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
    camera.position.set(0, 2.4, 8.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.style.cursor = "pointer";
    mount.appendChild(renderer.domElement);

    const labelRenderer = new CSS2DRenderer();
    labelRenderer.domElement.style.position = "absolute";
    labelRenderer.domElement.style.inset = "0";
    labelRenderer.domElement.style.pointerEvents = "none";
    mount.appendChild(labelRenderer.domElement);

    scene.add(new THREE.AmbientLight("#c5d4ea", 0.55));
    const key = new THREE.PointLight("#9ec9e8", 28, 32);
    key.position.set(0, 6, 4);
    scene.add(key);
    const rim = new THREE.PointLight("#ff4fd8", 22, 26);
    rim.position.set(-6, 3, -2);
    scene.add(rim);
    const warm = new THREE.PointLight("#ffb020", 12, 18);
    warm.position.set(5, 2, 1);
    scene.add(warm);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(18, 64),
      new THREE.MeshStandardMaterial({ color: "#07101c", metalness: 0.72, roughness: 0.28 }),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const grid = new THREE.GridHelper(28, 36, "#1b4d66", "#0c2230");
    grid.position.y = 0.01;
    scene.add(grid);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(5.4, 0.018, 8, 96),
      new THREE.MeshBasicMaterial({ color: "#5ce1ff", transparent: true, opacity: 0.42 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.03;
    scene.add(ring);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(7.2, 0.01, 8, 96),
      new THREE.MeshBasicMaterial({ color: "#ff4fd8", transparent: true, opacity: 0.22 }),
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.04;
    scene.add(outerRing);

    const particles = makeParticles();
    scene.add(particles);

    const beams = makeBeams();
    scene.add(beams);

    const slots: Slot[] = [];
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    function clearSlots() {
      for (const slot of slots) {
        scene.remove(slot.group);
        slot.group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
            const material = child.material;
            if (Array.isArray(material)) {
              material.forEach((item) => {
                if ("map" in item && item.map) item.map.dispose();
                item.dispose();
              });
            } else {
              if ("map" in material && material.map) material.map.dispose();
              material.dispose();
            }
          }
        });
        slot.label.element.remove();
      }
      slots.length = 0;
    }

    function layout() {
      clearSlots();
      const items = projectsRef.current;
      const count = Math.max(items.length, 1);
      items.forEach((project, index) => {
        const narrow = mountEl.clientWidth < 700;
        const columns = narrow ? 2 : Math.min(4, Math.max(2, Math.ceil(Math.sqrt(count))));
        const row = Math.floor(index / columns);
        const column = index % columns;
        const rowCount = Math.min(columns, count - row * columns);
        const gap = narrow ? 2.05 : 2.28;
        const recency = recencyOf(project.updated);
        const depth = recency === "today" ? -0.2 : recency === "week" ? -0.55 : -0.9;
        const group = new THREE.Group();
        const base = narrow ? 0.72 : 1;
        group.scale.setScalar(base);
        group.position.set((column - (rowCount - 1) / 2) * gap, (narrow ? 4.35 : 2.46) - row * (narrow ? 0.8 : 1.02), depth);
        group.userData.id = project.id;

        const color = project.availability === "offline" ? "#8aa0b8" : KIND_COLOR[project.kind];
        const canvas = document.createElement("canvas");
        canvas.width = 768;
        canvas.height = 480;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        drawPlate(canvas, project, 0, false, null, narrow);

        const side = new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.35,
          metalness: 0.4,
          roughness: 0.3,
        });
        const face = new THREE.MeshBasicMaterial({ map: texture });
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(1.42, 0.9, 0.14),
          [side, side, side, side, face, side],
        );
        body.userData.id = project.id;
        group.add(body);

        const edge = new THREE.LineSegments(
          new THREE.EdgesGeometry(body.geometry),
          new THREE.LineBasicMaterial({ color: "#e8fbff", transparent: true, opacity: 0.7 }),
        );
        edge.userData.id = project.id;
        group.add(edge);

        const halo = new THREE.Mesh(
          new THREE.PlaneGeometry(1.52, 1.02),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.0,
            depthWrite: false,
          }),
        );
        halo.position.z = -0.08;
        group.add(halo);

        const labelEl = document.createElement("div");
        labelEl.className = "spatial-label";
        labelEl.style.pointerEvents = "none";
        const kindEl = document.createElement("span");
        const badge = recencyLabel(recency);
        kindEl.textContent = project.availability === "offline" ? "not connected" : badge ?? project.kind;
        const nameEl = document.createElement("strong");
        nameEl.textContent = project.name;
        const whyEl = document.createElement("em");
        whyEl.textContent = project.whyHere;
        labelEl.append(kindEl, nameEl, whyEl);
        labelEl.addEventListener("pointerdown", (event) => {
          event.stopPropagation();
          onSelectRef.current(project.id);
        });
        const label = new CSS2DObject(labelEl);
        label.position.set(0, narrow ? -0.72 : 0.52, 0);
        group.add(label);

        scene.add(group);
        slots.push({
          id: project.id,
          group,
          target: group.position.clone(),
          label,
          project,
          canvas,
          texture,
          halo,
          thumb: loadThumb(project, rootsRef.current),
        });
      });
    }

    layout();
    let signature = roomSignature(projectsRef.current, mountEl.clientWidth < 700);

    const resize = () => {
      const width = mountEl.clientWidth || 1;
      const height = mount.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      labelRenderer.setSize(width, height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    let dragging = false;
    let dragged = false;
    let lastX = 0;
    let lastY = 0;
    let orbitX = 0;
    let orbitY = 0;
    let zoom = 1;
    let hoveredId: string | null = null;

    const hitId = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const bodies = slots
        .map((slot) => slot.group.children[0])
        .filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
      const hits = raycaster.intersectObjects(bodies, false);
      return idFromHit(hits[0]?.object ?? null) ?? null;
    };

    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      dragged = false;
      lastX = event.clientX;
      lastY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (dragging) {
        const dx = event.clientX - lastX;
        const dy = event.clientY - lastY;
        if (Math.hypot(dx, dy) > 4) dragged = true;
        orbitX = THREE.MathUtils.clamp(orbitX + dx * 0.004, -0.34, 0.34);
        orbitY = THREE.MathUtils.clamp(orbitY + dy * 0.003, -0.1, 0.08);
        lastX = event.clientX;
        lastY = event.clientY;
        return;
      }
      hoveredId = hitId(event);
      renderer.domElement.style.cursor = hoveredId ? "pointer" : "grab";
    };
    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      if (!dragged) {
        const id = hitId(event);
        if (id) onSelectRef.current(id);
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom = THREE.MathUtils.clamp(zoom + event.deltaY * 0.0012, 0.92, 1.35);
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    let raf = 0;
    let lastPaint = 0;
    const cameraTarget = new THREE.Vector3(0, 2.2, 8.2);
    const lookTarget = new THREE.Vector3(0, 1.2, 0);
    const tick = (now: number) => {
      const nextSignature = roomSignature(projectsRef.current, mountEl.clientWidth < 700);
      if (nextSignature !== signature) {
        signature = nextSignature;
        layout();
        resize();
      }

      const time = now / 1000;
      const paint = now - lastPaint > 50;
      const narrow = mountEl.clientWidth < 700;
      if (paint) lastPaint = now;

      for (const slot of slots) {
        const isSelected = slot.id === selectedRef.current;
        const isHovered = slot.id === hoveredId;
        const lift = isSelected
          ? slot.target.clone().add(new THREE.Vector3(0, narrow ? 0.06 : 0.08, narrow ? 0.22 : 0.32))
          : slot.target;
        const bob = isSelected ? Math.sin(time * 0.8) * 0.018 : Math.sin(time * 0.45 + slot.target.x) * 0.012;
        slot.group.position.lerp(lift.clone().add(new THREE.Vector3(0, bob, 0)), 0.06);
        const base = narrow ? 0.72 : 1;
        const selectedScale = isSelected ? (narrow ? 1.04 : 1.06) : isHovered ? 1.03 : 1;
        const nextScale = base * selectedScale;
        slot.group.scale.lerp(new THREE.Vector3(nextScale, nextScale, 1), 0.08);
        slot.group.lookAt(camera.position.x, slot.group.position.y, camera.position.z);
        const body = slot.group.children[0];
        if (body instanceof THREE.Mesh && Array.isArray(body.material)) {
          for (const material of body.material) {
            if (material instanceof THREE.MeshStandardMaterial) {
              material.emissiveIntensity = isSelected ? 0.42 : isHovered ? 0.3 : 0.16;
            }
          }
        }
        if (slot.halo.material instanceof THREE.MeshBasicMaterial) {
          slot.halo.material.opacity = isSelected ? 0.2 : isHovered ? 0.14 : 0.05;
        }
        if (paint) {
          drawPlate(slot.canvas, slot.project, time, isSelected, slot.thumb, narrow);
          slot.texture.needsUpdate = true;
        }
        slot.label.element.classList.toggle("spatial-label-active", isSelected);
        slot.label.element.classList.toggle("spatial-label-hover", isHovered);
        const showLabel = narrow || isSelected || isHovered;
        slot.label.element.style.opacity = showLabel ? "1" : "0";
      }

      const distance = (narrow ? 7.8 : 9.3) * zoom;
      cameraTarget.set(Math.sin(orbitX) * distance, (narrow ? 2.45 : 2.05) + orbitY * 2.2, Math.cos(orbitX) * distance);
      lookTarget.set(0, narrow ? 2.2 : 1.42, 0);
      camera.position.lerp(cameraTarget, 0.045);
      camera.lookAt(lookTarget);
      ring.rotation.z += 0.0012;
      outerRing.rotation.z -= 0.0007;
      particles.rotation.y = time * 0.012;
      beams.children.forEach((beam, index) => {
        beam.rotation.z = Math.sin(time * 0.4 + index) * 0.08;
      });

      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
      const roomBox = mountEl.getBoundingClientRect();
      const safeTop = roomBox.top + (narrow ? 6 : 246);
      for (const slot of slots) {
        if (slot.label.element.style.opacity === "0") continue;
        const box = slot.label.element.getBoundingClientRect();
        if (box.top < safeTop || box.bottom < roomBox.top || box.top > roomBox.bottom - 4) {
          slot.label.element.style.opacity = "0";
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      clearSlots();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      if (labelRenderer.domElement.parentNode === mount) mount.removeChild(labelRenderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="spatial-room" />;
}

function roomSignature(projects: Project[], narrow: boolean): string {
  return `${projects.map((project) => `${project.id}:${project.updated}:${project.availability ?? "ready"}`).join("|")}:${narrow ? "n" : "w"}`;
}

function idFromHit(object: THREE.Object3D | null): string | undefined {
  let current = object;
  while (current) {
    if (typeof current.userData.id === "string") return current.userData.id;
    current = current.parent;
  }
  return undefined;
}

function makeParticles() {
  const count = 280;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 16;
    positions[i * 3 + 1] = Math.random() * 5.5;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 12;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ color: "#9be7ff", size: 0.035, transparent: true, opacity: 0.7 }),
  );
}

function makeBeams() {
  const group = new THREE.Group();
  for (let i = 0; i < 4; i += 1) {
    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(0.08, 6),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? "#5ce1ff" : "#ff4fd8",
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
      }),
    );
    beam.position.set(-4 + i * 2.6, 3, -4.5);
    group.add(beam);
  }
  return group;
}

function loadThumb(project: Project, roots: string[]): HTMLImageElement | HTMLVideoElement | null {
  if (project.availability === "offline") return null;
  const image = project.files.find((file) => file.kind === "image");
  const video = project.files.find((file) => file.kind === "video");
  const imageSrc = image?.previewUrl ?? previewUrl(image, roots);
  if (imageSrc) {
    const element = new Image();
    element.crossOrigin = "anonymous";
    element.src = imageSrc;
    return element;
  }
  const videoSrc = video?.previewUrl ?? previewUrl(video, roots);
  if (!videoSrc) {
    const audio = project.files.find((file) => file.kind === "audio");
    const audioSrc = audio?.previewUrl ?? previewUrl(audio, roots);
    if (!audioSrc) return null;
    const element = new Image();
    void waveformImage(audioSrc).then((url) => {
      if (url) element.src = url;
    });
    return element;
  }
  const element = document.createElement("video");
  element.muted = true;
  element.playsInline = true;
  element.preload = "metadata";
  element.src = videoSrc;
  element.addEventListener("loadeddata", () => {
    element.currentTime = Math.min(0.4, element.duration || 0.4);
  });
  return element;
}

function drawPlate(
  canvas: HTMLCanvasElement,
  project: Project,
  time: number,
  selected: boolean,
  thumb: HTMLImageElement | HTMLVideoElement | null,
  compact = false,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const color = project.availability === "offline" ? "#8aa0b8" : KIND_COLOR[project.kind];
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#102033");
  bg.addColorStop(1, "#140c22");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = color;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;

  drawCorners(ctx, w, h, color);
  if (!drawThumb(ctx, thumb)) drawKindArt(ctx, project, time, color);

  ctx.fillStyle = "rgba(2, 6, 14, 0.88)";
  ctx.fillRect(16, 338, w - 32, 124);
  ctx.fillStyle = color;
  ctx.fillRect(16, 338, 8, 124);

  ctx.fillStyle = color;
  ctx.font = compact ? "700 28px sans-serif" : "700 22px sans-serif";
  ctx.fillText(project.kind.toUpperCase(), 40, compact ? 368 : 374);
  ctx.fillStyle = "#ffffff";
  ctx.font = compact ? "700 64px sans-serif" : "700 42px sans-serif";
  ctx.fillText(fit(project.name, compact ? 16 : 26), 40, compact ? 430 : 424);

  ctx.fillStyle = "rgba(232, 251, 255, 0.86)";
  ctx.font = "600 20px sans-serif";
  const badge = project.availability === "offline" ? "not connected" : recencyLabel(recencyOf(project.updated)) ?? project.status;
  ctx.fillText(`${badge}   ${project.files.length} files`, 40, 450);
  ctx.fillStyle = "rgba(232, 251, 255, 0.62)";
  ctx.font = "600 18px sans-serif";
  ctx.fillText(fit(project.location, 34), 280, 450);

  if (selected) {
    const scan = ((time * 80) % (h + 40)) - 20;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(0, scan, w, 10);
  }
}

async function waveformImage(src: string): Promise<string | null> {
  try {
    const response = await fetch(src);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    const context = new AudioContext();
    const audio = await context.decodeAudioData(buffer.slice(0));
    await context.close();
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 320;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const data = audio.getChannelData(0);
    const bars = 48;
    const step = Math.max(1, Math.floor(data.length / bars));
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0, 0, 768, 320);
    ctx.fillStyle = "#d7c4a3";
    for (let i = 0; i < bars; i += 1) {
      let peak = 0;
      for (let j = 0; j < step; j += 1) peak = Math.max(peak, Math.abs(data[i * step + j] ?? 0));
      const height = Math.max(8, peak * 240);
      ctx.fillRect(24 + i * 15, 160 - height / 2, 8, height);
    }
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

function drawThumb(ctx: CanvasRenderingContext2D, thumb: HTMLImageElement | HTMLVideoElement | null): boolean {
  if (!thumb) return false;
  const ready = thumb instanceof HTMLImageElement ? thumb.complete && thumb.naturalWidth > 0 : thumb.readyState >= 2;
  if (!ready) return false;
  const width = thumb instanceof HTMLImageElement ? thumb.naturalWidth : thumb.videoWidth;
  const height = thumb instanceof HTMLImageElement ? thumb.naturalHeight : thumb.videoHeight;
  if (!width || !height) return false;
  const scale = Math.max(768 / width, 320 / height);
  const dw = width * scale;
  const dh = height * scale;
  ctx.drawImage(thumb, (768 - dw) / 2, (320 - dh) / 2, dw, dh);
  ctx.fillStyle = "rgba(4, 8, 16, 0.28)";
  ctx.fillRect(0, 0, 768, 320);
  return true;
}

function drawCorners(ctx: CanvasRenderingContext2D, w: number, h: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  const marks: Array<[number, number, number, number]> = [
    [16, 16, 42, 16],
    [16, 16, 16, 42],
    [w - 16, 16, w - 42, 16],
    [w - 16, 16, w - 16, 42],
    [16, h - 16, 42, h - 16],
    [16, h - 16, 16, h - 42],
    [w - 16, h - 16, w - 42, h - 16],
    [w - 16, h - 16, w - 16, h - 42],
  ];
  for (const [x1, y1, x2, y2] of marks) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

function drawKindArt(ctx: CanvasRenderingContext2D, project: Project, time: number, color: string) {
  if (project.kind === "game") drawGameArt(ctx, time, color, project.id);
  else if (project.kind === "music") drawMusicArt(ctx, time, color);
  else if (project.kind === "model3d") drawModelArt(ctx, time, color);
  else if (project.kind === "video") drawVideoArt(ctx, time, color);
  else if (project.kind === "tool") drawToolArt(ctx, time, color);
  else drawDocsArt(ctx, time, color);
}

function drawGameArt(ctx: CanvasRenderingContext2D, time: number, color: string, id: string) {
  ctx.strokeStyle = "rgba(92, 225, 255, 0.28)";
  ctx.lineWidth = 2;
  for (let x = 40; x < 730; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 28);
    ctx.lineTo(x, 310);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(4, 12, 24, 0.45)";
  ctx.fillRect(40, 248, 688, 62);
  const px = 80 + ((time * 90 + id.length * 24) % 520);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.fillRect(px, 188, 34, 52);
  ctx.beginPath();
  ctx.arc(560, 110 + Math.sin(time * 2.2) * 16, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffb020";
  ctx.fillRect(150, 220, 24, 24);
  ctx.fillRect(340, 168, 24, 24);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(px + 10, 200, 8, 8);
}

function drawMusicArt(ctx: CanvasRenderingContext2D, time: number, color: string) {
  for (let i = 0; i < 32; i += 1) {
    const amp = 28 + Math.abs(Math.sin(time * 4.2 + i * 0.42)) * 150;
    ctx.fillStyle = i % 3 === 0 ? color : "#7af0ff";
    ctx.fillRect(36 + i * 20, 168 - amp / 2, 12, amp);
  }
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(680, 78, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(680, 78, 10, 0, Math.PI * 2);
  ctx.stroke();
}

function drawModelArt(ctx: CanvasRenderingContext2D, time: number, color: string) {
  ctx.save();
  ctx.translate(384, 160);
  ctx.rotate(time * 0.7);
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.strokeRect(-78, -78, 156, 156);
  ctx.strokeRect(-48, -48, 96, 96);
  ctx.beginPath();
  ctx.moveTo(-78, -78);
  ctx.lineTo(-48, -48);
  ctx.moveTo(78, -78);
  ctx.lineTo(48, -48);
  ctx.moveTo(-78, 78);
  ctx.lineTo(-48, 48);
  ctx.moveTo(78, 78);
  ctx.lineTo(48, 48);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#ffd27a";
  ctx.beginPath();
  ctx.arc(120, 78, 12, 0, Math.PI * 2);
  ctx.arc(640, 230, 10, 0, Math.PI * 2);
  ctx.fill();
}

function drawVideoArt(ctx: CanvasRenderingContext2D, time: number, color: string) {
  for (let i = 0; i < 4; i += 1) {
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 3;
    ctx.strokeRect(36 + i * 180, 42, 160, 108);
    ctx.fillStyle = i === Math.floor(time) % 4 ? color : "rgba(255,255,255,0.12)";
    ctx.fillRect(46 + i * 180, 52, 140, 88);
  }
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.fillRect(36, 190, 696, 14);
  ctx.fillStyle = color;
  ctx.fillRect(36, 190, (time * 90) % 696, 14);
  ctx.fillStyle = "#ffb020";
  ctx.fillRect(70, 230, 220, 22);
  ctx.fillRect(330, 230, 120, 22);
  ctx.fillStyle = "#7af0ff";
  ctx.fillRect(480, 230, 160, 22);
}

function drawToolArt(ctx: CanvasRenderingContext2D, time: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i += 1) {
    const y = 52 + i * 52;
    ctx.beginPath();
    ctx.moveTo(48, y);
    ctx.lineTo(280, y);
    ctx.stroke();
    ctx.fillStyle = i === Math.floor(time * 2) % 5 ? "#ffffff" : color;
    ctx.fillRect(310, y - 12, 90 + ((i * 36 + time * 28) % 240), 24);
  }
}

function drawDocsArt(ctx: CanvasRenderingContext2D, time: number, color: string) {
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(56, 36, 280, 270);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.strokeRect(56, 36, 280, 270);
  for (let i = 0; i < 7; i += 1) {
    ctx.fillStyle = i === Math.floor(time) % 7 ? "#ffffff" : "rgba(255,255,255,0.45)";
    ctx.fillRect(84, 64 + i * 32, 210 - (i % 3) * 28, 12);
  }
  ctx.fillStyle = "rgba(154, 215, 255, 0.22)";
  ctx.fillRect(380, 70, 300, 200);
  ctx.strokeStyle = color;
  ctx.strokeRect(380, 70, 300, 200);
}

function fit(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
