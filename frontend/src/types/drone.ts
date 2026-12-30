export type SemanticComponentLabel =
  | "Unassigned"
  | "Frame"
  | "Front-left arm"
  | "Front-right arm"
  | "Rear-left arm"
  | "Rear-right arm"
  | "Motor"
  | "Propeller"
  | "Battery"
  | "Payload";

export const SEMANTIC_LABELS: SemanticComponentLabel[] = [
  "Unassigned",
  "Frame",
  "Front-left arm",
  "Front-right arm",
  "Rear-left arm",
  "Rear-right arm",
  "Motor",
  "Propeller",
  "Battery",
  "Payload",
];

export interface BoundingBox {
  min: [number, number, number];
  max: [number, number, number];
  dimensions: [number, number, number];
  center: [number, number, number];
}

export interface MeshComponent {
  id: string;
  project_id: string;
  drone_model_id: string;
  mesh_name: string;
  mesh_index: number;
  semantic_label: SemanticComponentLabel;
  vertex_count: number;
  face_count: number;
  assignment_source: "manual" | "name_heuristic";
}

export interface DroneModel {
  id: string;
  project_id: string;
  file_name: string;
  file_format: "stl" | "obj" | "glb" | "gltf";
  file_size_bytes: number;
  vertex_count: number;
  face_count: number;
  mesh_count: number;
  bounding_box: BoundingBox | null;
  estimated_volume_m3: number | null;
  scale_factor: number;
  is_watertight: boolean | null;
  uploaded_at: string;
  file_url: string;
  components: MeshComponent[];
  geometry_note: string;
}

export type CameraPreset = "isometric" | "front" | "side" | "top";
export type RenderMode = "solid" | "wireframe";

export interface BuiltinModelItem {
  id: string;
  name: string;
  drone_type: string;
  motor_count: number;
  description: string;
  total_mass_kg: number;
  arm_length_m: number;
}
