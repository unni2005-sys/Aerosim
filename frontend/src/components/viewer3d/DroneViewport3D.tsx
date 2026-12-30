import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { GizmoHelper, GizmoViewport, Grid, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useAppStore } from "../../store/useAppStore";
import { resolveApiUrl } from "../../services/apiClient";
import type { CameraPreset, DroneModel, RenderMode } from "../../types/drone";

export interface DroneViewportHandle {
  applyCameraPreset: (preset: CameraPreset) => void;
  captureThumbnail: () => string | null;
}

interface DroneViewport3DProps {
  model: DroneModel;
  renderMode: RenderMode;
  showGrid: boolean;
  showAxes: boolean;
  selectedMeshIndex: number | null;
  onSelectMeshIndex: (index: number | null) => void;
  onViewerReady?: (captureFn: () => string | null) => void;
  onLoadStateChange?: (loading: boolean, error: string | null) => void;
}

interface LoadedMeshItem {
  meshIndex: number;
  meshName: string;
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m?.dispose());
    }
  });
}

async function loadThreeObjectFromModel(model: DroneModel): Promise<THREE.Object3D> {
  const url = resolveApiUrl(`${model.file_url}?v=${encodeURIComponent(model.uploaded_at)}`);
  const ext = model.file_format.toLowerCase();

  if (ext === "stl") {
    const loader = new STLLoader();
    const geometry = await loader.loadAsync(url);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      color: "#94a3b8",
      metalness: 0.35,
      roughness: 0.45,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "Primary Mesh";
    const group = new THREE.Group();
    group.add(mesh);
    return group;
  }

  if (ext === "obj") {
    const loader = new OBJLoader();
    const obj = await loader.loadAsync(url);
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.computeVertexNormals();
        child.material = new THREE.MeshStandardMaterial({
          color: "#94a3b8",
          metalness: 0.3,
          roughness: 0.5,
        });
      }
    });
    return obj;
  }

  if (ext === "glb" || ext === "gltf") {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    return gltf.scene;
  }

  throw new Error(`Unsupported 3D format: ${ext}`);
}

interface SceneContentProps {
  model: DroneModel;
  renderMode: RenderMode;
  showGrid: boolean;
  showAxes: boolean;
  selectedMeshIndex: number | null;
  onSelectMeshIndex: (index: number | null) => void;
  cameraCommand: { preset: CameraPreset; seq: number } | null;
  onReadyForSnapshot: () => void;
  onLoadStateChange?: (loading: boolean, error: string | null) => void;
}

function SceneContent({
  model,
  renderMode,
  showGrid,
  showAxes,
  selectedMeshIndex,
  onSelectMeshIndex,
  cameraCommand,
  onReadyForSnapshot,
  onLoadStateChange,
}: SceneContentProps) {
  const { camera } = useThree();
  const isDark = useAppStore((s) => s.theme === "dark");
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [loadedRoot, setLoadedRoot] = useState<THREE.Object3D | null>(null);
  const [modelRadius, setModelRadius] = useState<number>(1.0);
  const [modelCenterY, setModelCenterY] = useState<number>(0.0);
  const meshMetaMap = useRef<Map<THREE.Mesh, LoadedMeshItem>>(new Map());
  const originalMaterials = useRef<Map<THREE.Mesh, THREE.Material | THREE.Material[]>>(new Map());

  const positionCamera = useCallback(
    (preset: CameraPreset, radius: number, targetY: number) => {
      const dist = Math.max(radius * 2.4, 0.35);
      const target = new THREE.Vector3(0, targetY, 0);

      switch (preset) {
        case "front":
          camera.position.set(0, targetY, dist);
          break;
        case "side":
          camera.position.set(dist, targetY, 0);
          break;
        case "top":
          camera.position.set(0, targetY + dist, 0.001);
          break;
        case "isometric":
        default:
          camera.position.set(dist * 0.72, targetY + dist * 0.55, dist * 0.72);
          break;
      }

      camera.near = Math.max(dist / 500, 0.001);
      camera.far = Math.max(dist * 100, 100);
      camera.updateProjectionMatrix();

      if (controlsRef.current) {
        controlsRef.current.target.copy(target);
        controlsRef.current.update();
      } else {
        camera.lookAt(target);
      }
    },
    [camera]
  );

  // Load 3D geometry whenever model file changes
  useEffect(() => {
    let cancelled = false;
    onLoadStateChange?.(true, null);

    loadThreeObjectFromModel(model)
      .then((root) => {
        if (cancelled) {
          disposeObject3D(root);
          return;
        }

        // Index meshes cleanly and clone materials so highlighting never mutates shared references
        const metaMap = new Map<THREE.Mesh, LoadedMeshItem>();
        const origMap = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
        let meshIdx = 0;
        root.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mat = child.material;
            const clonedMat = Array.isArray(mat)
              ? mat.map((m) => m.clone())
              : mat
              ? mat.clone()
              : new THREE.MeshStandardMaterial({ color: "#94a3b8", roughness: 0.45, metalness: 0.3 });
            const mats = Array.isArray(clonedMat) ? clonedMat : [clonedMat];
            mats.forEach((m) => {
              if (m instanceof THREE.MeshStandardMaterial && m.vertexColors && m.roughness > 0.8) {
                m.roughness = 0.42;
                m.metalness = 0.22;
              }
            });
            child.material = clonedMat;
            child.castShadow = true;
            child.receiveShadow = true;
            origMap.set(child, clonedMat);
            metaMap.set(child, {
              meshIndex: meshIdx,
              meshName: child.name || `Mesh_${meshIdx}`,
            });
            meshIdx += 1;
          }
        });

        meshMetaMap.current = metaMap;
        originalMaterials.current = origMap;

        setLoadedRoot((prev) => {
          if (prev) disposeObject3D(prev);
          return root;
        });
        onLoadStateChange?.(false, null);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load 3D model in viewport.";
          onLoadStateChange?.(false, msg);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [model.id, model.file_url, model.uploaded_at, model.file_format, onLoadStateChange]);

  // Dispose on unmount
  useEffect(() => {
    return () => {
      if (loadedRoot) disposeObject3D(loadedRoot);
    };
  }, [loadedRoot]);

  // Apply scale factor, center horizontally on X/Z, rest on Y=0 grid, and frame camera
  useEffect(() => {
    if (!loadedRoot) return;

    loadedRoot.scale.setScalar(model.scale_factor);
    loadedRoot.position.set(0, 0, 0);
    loadedRoot.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(loadedRoot);
    if (!box.isEmpty()) {
      const center = new THREE.Vector3();
      box.getCenter(center);
      loadedRoot.position.set(-center.x, -box.min.y, -center.z);
      loadedRoot.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(loadedRoot);
      const sphere = new THREE.Sphere();
      scaledBox.getBoundingSphere(sphere);

      const radius = Math.max(sphere.radius, 0.05);
      const centerY = Math.max(sphere.center.y, 0.0);
      setModelRadius(radius);
      setModelCenterY(centerY);
      positionCamera("isometric", radius, centerY);

      // Signal snapshot readiness on next animation frame
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          onReadyForSnapshot();
        });
      });
    }
  }, [loadedRoot, model.scale_factor, positionCamera, onReadyForSnapshot]);

  // Handle explicit camera preset commands
  useEffect(() => {
    if (!cameraCommand) return;
    positionCamera(cameraCommand.preset, modelRadius, modelCenterY);
  }, [cameraCommand, modelRadius, modelCenterY, positionCamera]);

  // Apply wireframe mode and component selection highlight
  useEffect(() => {
    if (!loadedRoot) return;

    loadedRoot.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const meta = meshMetaMap.current.get(child);
      const isSelected = selectedMeshIndex !== null && meta?.meshIndex === selectedMeshIndex;

      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((mat) => {
        if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
          mat.wireframe = renderMode === "wireframe";
          if (isSelected) {
            mat.emissive.set("#2563eb");
            mat.emissiveIntensity = 0.65;
          } else {
            mat.emissive.set("#000000");
            mat.emissiveIntensity = 0;
          }
          mat.needsUpdate = true;
        }
      });
    });
  }, [loadedRoot, renderMode, selectedMeshIndex]);

  const handlePointerClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const hitObj = event.object;
    if (hitObj instanceof THREE.Mesh) {
      const meta = meshMetaMap.current.get(hitObj);
      if (meta) {
        onSelectMeshIndex(meta.meshIndex);
      }
    }
  };

  const gridSize = Math.max(Math.ceil(modelRadius * 6), 2);
  const cellSize = gridSize >= 10 ? 1 : 0.25;

  return (
    <>
      <color attach="background" args={[isDark ? "#0b1120" : "#f1f5f9"]} />
      <ambientLight intensity={isDark ? 0.95 : 0.85} />
      <directionalLight position={[5, 8, 5]} intensity={1.15} castShadow />
      <directionalLight position={[-5, 3, -4]} intensity={0.5} />

      {showGrid && (
        <Grid
          args={[gridSize, gridSize]}
          cellSize={cellSize}
          cellThickness={0.5}
          cellColor={isDark ? "#1e293b" : "#cbd5e1"}
          sectionSize={cellSize * 4}
          sectionThickness={1}
          sectionColor={isDark ? "#334155" : "#94a3b8"}
          fadeDistance={gridSize * 2.5}
          position={[0, 0, 0]}
        />
      )}

      {showAxes && (
        <>
          <axesHelper args={[Math.max(modelRadius * 1.2, 0.35)]} />
          <GizmoHelper alignment="bottom-right" margin={[64, 64]}>
            <GizmoViewport
              axisColors={["#ef4444", "#16a34a", "#2563eb"]}
              labelColor={isDark ? "#e2e8f0" : "#0f172a"}
            />
          </GizmoHelper>
        </>
      )}

      {loadedRoot && (
        <primitive object={loadedRoot} onClick={handlePointerClick} />
      )}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={Math.max(modelRadius * 0.25, 0.02)}
        maxDistance={Math.max(modelRadius * 20, 20)}
      />
    </>
  );
}

export const DroneViewport3D = forwardRef<DroneViewportHandle, DroneViewport3DProps>(
  function DroneViewport3D(
    {
      model,
      renderMode,
      showGrid,
      showAxes,
      selectedMeshIndex,
      onSelectMeshIndex,
      onViewerReady,
      onLoadStateChange,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [cameraCommand, setCameraCommand] = useState<{ preset: CameraPreset; seq: number } | null>(
      null
    );
    const seqRef = useRef(0);
    const snapshotFiredForModel = useRef<string | null>(null);

    const captureThumbnail = useCallback((): string | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      try {
        return canvas.toDataURL("image/png");
      } catch {
        return null;
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        applyCameraPreset: (preset: CameraPreset) => {
          seqRef.current += 1;
          setCameraCommand({ preset, seq: seqRef.current });
        },
        captureThumbnail,
      }),
      [captureThumbnail]
    );

    const handleReadyForSnapshot = useCallback(() => {
      const key = `${model.id}:${model.uploaded_at}`;
      if (snapshotFiredForModel.current === key) return;
      snapshotFiredForModel.current = key;
      onViewerReady?.(captureThumbnail);
    }, [model.id, model.uploaded_at, onViewerReady, captureThumbnail]);

    return (
      <div className="relative h-full w-full bg-slate-100">
        <Canvas
          shadows
          dpr={[1, 2]}
          gl={{ preserveDrawingBuffer: true, antialias: true }}
          onCreated={({ gl }) => {
            canvasRef.current = gl.domElement;
          }}
          onPointerMissed={() => onSelectMeshIndex(null)}
        >
          <SceneContent
            model={model}
            renderMode={renderMode}
            showGrid={showGrid}
            showAxes={showAxes}
            selectedMeshIndex={selectedMeshIndex}
            onSelectMeshIndex={onSelectMeshIndex}
            cameraCommand={cameraCommand}
            onReadyForSnapshot={handleReadyForSnapshot}
            onLoadStateChange={onLoadStateChange}
          />
        </Canvas>
      </div>
    );
  }
);
