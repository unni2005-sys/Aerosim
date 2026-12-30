export interface SolverCapability {
  name: string;
  available: boolean;
  detail: string;
}

export interface SystemStatus {
  app_name: string;
  version: string;
  python_version: string;
  database_engine: string;
  unit_system: string;
  data_directory: string;
  capabilities: SolverCapability[];
  disclaimer: string;
}
