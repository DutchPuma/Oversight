"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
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
};

export function SpatialRoom({
  projects,
  selectedId,
  onSelect,
}: {
  projects: Project[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const projectsRef = useRef(projects);
  const selectedRef = useRef(selectedId);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    projectsRef.current = projects;
    selectedRef.current = selectedId;
    onSelectRef.current = onSelect;
  }, [projects, selectedId, onSelect]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const mountEl = mount;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#04060c");
    scene.fog = new THREE.FogExp2("#04060c", 0.045);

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

    scene.add(new THREE.AmbientLight("#8fb7ff", 0.35));
    const key = new THREE.PointLight("#5ce1ff", 40, 30);
    key.position.set(0, 6, 4);
    scene.add(key);
    const rim = new THREE.PointLight("#ff4fd8", 18, 24);
    rim.position.set(-6, 3, -2);
    scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(18, 64),
      new THREE.MeshStandardMaterial({ color: "#07101c", metalness: 0.6, roughness: 0.35 }),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const grid = new THREE.GridHelper(28, 28, "#1b4d66", "#0c2230");
    grid.position.y = 0.01;
    scene.add(grid);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(5.4, 0.015, 8, 80),
      new THREE.MeshBasicMaterial({ color: "#5ce1ff", transparent: true, opacity: 0.35 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.03;
    scene.add(ring);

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
        const columns = narrow ? 3 : Math.ceil(count / 2);
        const row = Math.floor(index / columns);
        const column = index % columns;
        const rowCount = Math.min(columns, count - row * columns);
        const gap = narrow ? 1.72 : 1.55;
        const group = new THREE.Group();
        group.position.set((column - (rowCount - 1) / 2) * gap, 2.55 - row * (narrow ? 0.7 : 0.9), -1.6);
        group.userData.id = project.id;

        const color = KIND_COLOR[project.kind];
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(1.28, 0.78, 0.1),
          new THREE.MeshStandardMaterial({
            map: makePlateTexture(project.name, project.kind, color),
            color: "#ffffff",
            emissive: color,
            emissiveIntensity: 0.12,
            metalness: 0.35,
            roughness: 0.32,
            transparent: true,
            opacity: 0.96,
          }),
        );
        body.userData.id = project.id;
        group.add(body);

        const edge = new THREE.LineSegments(
          new THREE.EdgesGeometry(body.geometry),
          new THREE.LineBasicMaterial({ color: "#e8fbff", transparent: true, opacity: 0.55 }),
        );
        edge.userData.id = project.id;
        group.add(edge);

        const labelEl = document.createElement("div");
        labelEl.className = "spatial-label";
        labelEl.style.pointerEvents = "auto";
        labelEl.innerHTML = `<span>${project.kind}</span><strong>${project.name}</strong>`;
        labelEl.addEventListener("pointerdown", (event) => {
          event.stopPropagation();
          onSelectRef.current(project.id);
        });
        const label = new CSS2DObject(labelEl);
        label.position.set(0, 0.72, 0);
        group.add(label);

        scene.add(group);
        slots.push({
          id: project.id,
          group,
          target: group.position.clone(),
          label,
        });
      });
    }

    layout();
    let signature = `${projectsRef.current.map((project) => project.id).join("|")}:${mountEl.clientWidth < 700 ? "n" : "w"}`;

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

    const onPointer = (event: PointerEvent) => {
      resize();
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const bodies = slots
        .map((slot) => slot.group.children[0])
        .filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
      const hits = raycaster.intersectObjects(bodies, false);
      const id = idFromHit(hits[0]?.object ?? null);
      if (id) onSelectRef.current(id);
    };
    renderer.domElement.addEventListener("pointerdown", onPointer);

    let raf = 0;
    const cameraTarget = new THREE.Vector3(0, 2.2, 8.2);
    const lookTarget = new THREE.Vector3(0, 1.2, 0);
    const tick = () => {
      const nextSignature = `${projectsRef.current.map((project) => project.id).join("|")}:${mountEl.clientWidth < 700 ? "n" : "w"}`;
      if (nextSignature !== signature) {
        signature = nextSignature;
        layout();
        resize();
      }

      for (const slot of slots) {
        const isSelected = slot.id === selectedRef.current;
        const lift = isSelected
          ? new THREE.Vector3(0, mountEl.clientWidth < 700 ? 0.42 : 0.55, 2.3)
          : slot.target;
        slot.group.position.lerp(lift, 0.08);
        const selectedScale = isSelected ? (mountEl.clientWidth < 700 ? 1.02 : 1.12) : narrowScale(mountEl.clientWidth);
        slot.group.scale.lerp(new THREE.Vector3(selectedScale, selectedScale, 1), 0.08);
        slot.group.lookAt(camera.position.x, slot.group.position.y, camera.position.z);
        const body = slot.group.children[0];
        if (body instanceof THREE.Mesh && body.material instanceof THREE.MeshStandardMaterial) {
          body.material.emissiveIntensity = isSelected ? 0.55 : 0.16;
        }
        slot.label.element.classList.toggle("spatial-label-active", isSelected);
        slot.label.element.style.opacity = "0";
      }

      const narrow = mountEl.clientWidth < 700;
      cameraTarget.set(0, narrow ? 1.45 : 1.85, narrow ? 7.6 : 8.2);
      lookTarget.set(0, narrow ? 1.15 : 1.35, 0);
      camera.position.lerp(cameraTarget, 0.06);
      camera.lookAt(lookTarget);
      ring.rotation.z += 0.002;

      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointer);
      clearSlots();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      if (labelRenderer.domElement.parentNode === mount) mount.removeChild(labelRenderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="spatial-room" />;
}

function narrowScale(width: number) {
  return width < 700 ? 1 : 1;
}

function idFromHit(object: THREE.Object3D | null): string | undefined {
  let current = object;
  while (current) {
    if (typeof current.userData.id === "string") return current.userData.id;
    current = current.parent;
  }
  return undefined;
}

function makePlateTexture(name: string, kind: string, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(4, 10, 18, 0.18)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(4, 10, 18, 0.82)";
    ctx.fillRect(24, 188, 464, 104);
    ctx.fillStyle = "#041018";
    ctx.font = "700 32px sans-serif";
    ctx.fillText(kind.toUpperCase(), 36, 64);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 48px sans-serif";
    const label = name.length > 18 ? `${name.slice(0, 17)}…` : name;
    ctx.fillText(label, 48, 260);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
