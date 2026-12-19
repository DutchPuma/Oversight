"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export function ModelStage({ title, src }: { title: string; src?: string | null }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const width = mount.clientWidth || 720;
    const height = mount.clientHeight || 360;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#050814");
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 3.1);
    camera.lookAt(0, 0.1, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const light = new THREE.PointLight("#5ce1ff", 18, 20);
    light.position.set(2, 3, 4);
    scene.add(light);
    scene.add(new THREE.AmbientLight("#ffffff", 0.35));

    const group = new THREE.Group();
    scene.add(group);

    const fallback = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({ color: "#5ce1ff", metalness: 0.4, roughness: 0.25, flatShading: true }),
    );
    group.add(fallback);

    if (src) {
      const loader = new GLTFLoader();
      loader.load(
        src,
        (gltf) => {
          group.remove(fallback);
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3()).length() || 1;
          model.scale.setScalar(1.8 / size);
          group.add(model);
        },
        undefined,
        () => undefined,
      );
    }

    const grid = new THREE.GridHelper(8, 16, "#1d4d66", "#102433");
    grid.position.y = -1.1;
    scene.add(grid);

    let raf = 0;
    const tick = () => {
      group.rotation.y += 0.01;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [src, title]);

  return (
    <div className="relative h-full min-h-64 w-full max-w-full overflow-hidden rounded-xl border border-cyan-300/15">
      <div ref={mountRef} className="h-full w-full" />
      <p className="pointer-events-none absolute left-3 top-3 text-xs text-cyan-100/70">
        {src ? `${title} · local model` : `${title} · turntable preview`}
      </p>
    </div>
  );
}
