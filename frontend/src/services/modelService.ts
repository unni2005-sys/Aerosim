import { apiRequest, resolveApiUrl } from "./apiClient";
import type { BuiltinModelItem, DroneModel, SemanticComponentLabel } from "../types/drone";

export const modelService = {
  listBuiltinModels(): Promise<BuiltinModelItem[]> {
    return apiRequest<BuiltinModelItem[]>("/models/builtin");
  },

  applyBuiltinModel(
    projectId: string,
    modelId: string,
    includeSpecs = true
  ): Promise<DroneModel> {
    return apiRequest<DroneModel>(
      `/projects/${projectId}/model/builtin/${encodeURIComponent(modelId)}?include_specs=${includeSpecs}`,
      { method: "POST" }
    );
  },

  getModel(projectId: string): Promise<DroneModel> {
    return apiRequest<DroneModel>(`/projects/${projectId}/model`);
  },

  uploadModel(
    projectId: string,
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<DroneModel> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", resolveApiUrl(`/projects/${projectId}/model`));

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as DroneModel);
          } catch {
            reject(new Error("Invalid JSON response from server."));
          }
          return;
        }
        let message = `Upload failed (HTTP ${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (typeof parsed?.detail === "string") {
            message = parsed.detail;
          }
        } catch {
          // ignore
        }
        reject(new Error(message));
      };

      xhr.onerror = () => {
        reject(new Error("Network error during 3D model upload."));
      };

      const formData = new FormData();
      formData.append("file", file);
      xhr.send(formData);
    });
  },

  updateScale(projectId: string, scaleFactor: number): Promise<DroneModel> {
    return apiRequest<DroneModel>(`/projects/${projectId}/model/scale`, {
      method: "PATCH",
      body: JSON.stringify({ scale_factor: scaleFactor }),
    });
  },

  updateComponents(
    projectId: string,
    assignments: Array<{ component_id: string; semantic_label: SemanticComponentLabel }>
  ): Promise<DroneModel> {
    return apiRequest<DroneModel>(`/projects/${projectId}/model/components`, {
      method: "PATCH",
      body: JSON.stringify({ assignments }),
    });
  },

  saveThumbnail(projectId: string, dataUrl: string): Promise<{ thumbnail_url: string }> {
    return apiRequest<{ thumbnail_url: string }>(`/projects/${projectId}/model/thumbnail`, {
      method: "POST",
      body: JSON.stringify({ data_url: dataUrl }),
    });
  },

  deleteModel(projectId: string): Promise<void> {
    return apiRequest<void>(`/projects/${projectId}/model`, {
      method: "DELETE",
    });
  },
};
