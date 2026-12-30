import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { DroneModel } from "../types/drone";
import { resolveApiUrl } from "../services/apiClient";

export interface PreparedDroneModel {
  root: THREE.Group;
  propellerMeshes: THREE.Mesh[];
  motorMeshes: THREE.Mesh[];
}

export async function loadAndPrepareDroneModel(
  model: DroneModel,
  normalizeForArena = false
): Promise<PreparedDroneModel> {
  const url = resolveApiUrl(`${model.file_url}?v=${encodeURIComponent(model.uploaded_at)}`);
  const ext = model.file_format.toLowerCase();
  let rawRoot: THREE.Object3D;

  if (ext === "stl") {
    const geom = await new STLLoader().loadAsync(url);
    geom.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: "#475569",
      metalness: 0.35,
      roughness: 0.45,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = "Primary Mesh";
    const grp = new THREE.Group();
    grp.add(mesh);
    rawRoot = grp;
  } else if (ext === "obj") {
    rawRoot = await new OBJLoader().loadAsync(url);
    rawRoot.traverse((c) => {
      if (c instanceof THREE.Mesh) {
        c.geometry.computeVertexNormals();
        c.material = new THREE.MeshStandardMaterial({
          color: "#475569",
          metalness: 0.3,
          roughness: 0.5,
        });
      }
    });
  } else {
    const gltf = await new GLTFLoader().loadAsync(url);
    rawRoot = gltf.scene;
  }

  // Build lookup maps from project's semantic component labels
  const labelByIndex = new Map<number, string>();
  const labelByName = new Map<string, string>();
  for (const comp of model.components ?? []) {
    labelByIndex.set(comp.mesh_index, comp.semantic_label);
    labelByName.set(comp.mesh_name.toLowerCase(), comp.semantic_label);
  }

  const propellerMeshes: THREE.Mesh[] = [];
  const motorMeshes: THREE.Mesh[] = [];

  let meshIdx = 0;
  rawRoot.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = true;

    const nameLower = (child.name || "").toLowerCase();
    const semantic =
      labelByName.get(nameLower) ?? labelByIndex.get(meshIdx) ?? "";

    const isProp =
      semantic === "Propeller" ||
      /prop|rotor|blade/i.test(nameLower);
    const isMotor =
      semantic === "Motor" ||
      /motor|stator/i.test(nameLower);

    if (isProp) {
      // Re-center geometry around its local bounding box center so rotation spins in place
      child.geometry = child.geometry.clone();
      child.geometry.computeBoundingBox();
      const bbox = child.geometry.boundingBox;
      if (bbox && !bbox.isEmpty()) {
        const center = new THREE.Vector3();
        bbox.getCenter(center);
        child.geometry.translate(-center.x, -center.y, -center.z);
        const offset = center
          .clone()
          .multiply(child.scale)
          .applyQuaternion(child.quaternion);
        child.position.add(offset);
      }
      // Clone material so per-propeller failure highlighting works independently
      if (child.material && !Array.isArray(child.material)) {
        child.material = child.material.clone();
      }
      propellerMeshes.push(child);
    } else if (isMotor) {
      if (child.material && !Array.isArray(child.material)) {
        child.material = child.material.clone();
      }
      motorMeshes.push(child);
    }

    if (
      child.material instanceof THREE.MeshStandardMaterial &&
      child.material.vertexColors &&
      child.material.roughness > 0.8
    ) {
      child.material.roughness = 0.42;
      child.material.metalness = 0.22;
    }

    meshIdx += 1;
  });

  rawRoot.scale.setScalar(model.scale_factor);
  rawRoot.updateMatrixWorld(true);

  const wrapper = new THREE.Group();
  wrapper.add(rawRoot);

  const box = new THREE.Box3().setFromObject(rawRoot);
  if (!box.isEmpty()) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    let normScale = 1;
    if (normalizeForArena) {
      const maxDim = Math.max(size.x, size.y, size.z);
      if (maxDim > 4 || maxDim < 0.15) {
        normScale = 0.65 / Math.max(maxDim, 0.001);
        wrapper.scale.setScalar(normScale);
      }
    }

    rawRoot.position.set(
      -center.x,
      normalizeForArena ? -box.min.y - 0.05 / normScale : -center.y,
      -center.z
    );
  }

  return { root: wrapper, propellerMeshes, motorMeshes };
}
