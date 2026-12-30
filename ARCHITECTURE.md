# AeroSim — System Architecture & Phased Implementation Plan

> **Disclaimer:** AeroSim is a virtual UAV engineering analysis and pre-prototyping simulation tool. Simulated `PASS` results indicate compliance with mathematical and simplified physical models under stated assumptions; they **do not** certify a real-world unmanned aerial vehicle as airworthy or safe for flight.

---

## 1. Repository & Module Structure

```text
Drone Siml/
├── ARCHITECTURE.md
├── README.md
├── backend/
│   ├── pyproject.toml
│   ├── data/                         # Runtime SQLite DB & uploaded 3D assets (gitignored)
│   │   ├── aerosim.db
│   │   └── models/
│   └── app/
│       ├── __init__.py
│       ├── main.py                   # FastAPI entrypoint, CORS, lifespan, static/API mounts
│       ├── config.py                 # Environment settings (DB URL, upload paths, solver flags)
│       ├── api/
│       │   ├── __init__.py
│       │   ├── system.py             # Health, solver capabilities, environment settings
│       │   ├── projects.py           # Project CRUD, duplicate, dashboard telemetry summary
│       │   ├── models.py             # [Phase 2] 3D upload (STL/OBJ/GLB/GLTF), metadata, meshes
│       │   ├── parameters.py         # [Phase 3] Physical parameter config & validation
│       │   ├── tests.py              # [Phase 5] Automated test suite execution
│       │   ├── simulations.py        # [Phase 5-7] Time-series simulation & failure replay data
│       │   └── reports.py            # [Phase 8] PDF engineering report generation
│       ├── models/                   # SQLAlchemy 2.0 ORM models (SQLite + PostgreSQL compatible)
│       │   ├── __init__.py
│       │   ├── project.py            # Project metadata & status
│       │   ├── drone.py              # DroneModelAsset & DroneParameters (JSON + typed columns)
│       │   ├── component.py          # MeshComponent semantic assignments
│       │   └── simulation.py         # SimulationRun, TestResult, FailureReplayArtifact
│       ├── schemas/                  # Pydantic v2 request/response contracts
│       │   ├── __init__.py
│       │   ├── project_schema.py
│       │   ├── drone_schema.py
│       │   └── simulation_schema.py
│       ├── database/
│       │   ├── __init__.py
│       │   ├── connection.py         # SQLAlchemy engine/session factory (SQLite default, PG-ready)
│       │   └── repositories.py       # Data access & real dashboard aggregation queries
│       ├── services/
│       │   ├── __init__.py
│       │   ├── model_processor.py    # [Phase 2] Trimesh parsing, validation, bounding box, volume
│       │   ├── geometry_service.py   # [Phase 2] Mesh inspection, component labeling, thumbnails
│       │   ├── validation_service.py # [Phase 3] SI unit checks, physical bounds, readiness gates
│       │   ├── simulation_orchestrator.py # [Phase 5] Runs tests, checks readiness, persists results
│       │   ├── recommendation_service.py  # [Phase 8] Deterministic rule-based engineering advisor
│       │   └── report_service.py     # [Phase 8] PDF engineering report builder
│       ├── simulation/               # Pure physics & numerical modules (UI/DB independent)
│       │   ├── __init__.py
│       │   ├── thrust.py             # [Phase 4] TWR, motor loading, hover & margin analysis
│       │   ├── battery.py            # [Phase 4] Voltage sag, C-rate, power draw, reserve endurance
│       │   ├── payload.py            # [Phase 4] Mass budget, CG shift, propulsion/structural load
│       │   ├── structural.py         # [Phase 4/6] Beam/frame FEM (SciPy) + optional CalculiX hook
│       │   ├── wind.py               # [Phase 5] Drag/gust force model & disturbance rejection
│       │   └── flight_dynamics.py    # [Phase 5/6] 6-DOF quadcopter rigid-body ODE + PID controller
│       └── tests/
│           ├── __init__.py
│           ├── test_projects_api.py  # Phase 1 API & DB integration tests
│           ├── test_thrust.py        # [Phase 4]
│           ├── test_battery.py       # [Phase 4]
│           ├── test_structural.py    # [Phase 4/6]
│           └── test_flight_dynamics.py # [Phase 5/6]
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── index.css                 # Engineering dark theme tokens & typography
        ├── types/
        │   ├── project.ts
        │   ├── drone.ts
        │   └── simulation.ts
        ├── services/
        │   ├── apiClient.ts
        │   └── projectService.ts
        ├── store/
        │   └── useAppStore.ts        # Zustand store: active project, projects, system status, UI nav
        ├── hooks/
        ├── components/
        │   ├── layout/
        │   │   ├── AppShell.tsx      # Top bar, left workbench rail, status bar
        │   │   └── StatusBadge.tsx   # PASS / FAIL / WARNING / NOT_RUN badges
        │   ├── projects/
        │   │   ├── CreateProjectModal.tsx
        │   │   └── EditProjectModal.tsx
        │   ├── viewer3d/             # [Phase 2/7] React Three Fiber + Three.js viewport
        │   ├── forms/                # [Phase 3] Physical parameter editors
        │   ├── charts/               # [Phase 5/6] Engineering time-series plots
        │   ├── simulation/           # [Phase 5-7] Test runner & 3D failure replay
        │   └── reports/              # [Phase 8] Report preview & export
        └── pages/
            ├── Dashboard.tsx         # Phase 1: KPIs, recent projects, simulation history
            ├── Projects.tsx          # Phase 1: Full CRUD project registry
            ├── ModelWorkspace.tsx    # Phase 2
            ├── Parameters.tsx        # Phase 3
            ├── TestLaboratory.tsx    # Phase 5
            ├── Results.tsx           # Phase 5/6
            ├── FailureAnalysis.tsx   # Phase 7
            ├── Reports.tsx           # Phase 8
            └── Settings.tsx          # Phase 1: Solver capabilities, DB info, unit defaults
```

---

## 2. Database Architecture (SQLite -> PostgreSQL Ready)

- Uses **SQLAlchemy 2.0** declarative models with `DATABASE_URL` configured in `backend/app/config.py`.
- Default: `sqlite:///./data/aerosim.db` with `check_same_thread=False` and WAL/foreign-key pragmas enabled on SQLite connections.
- Switching to PostgreSQL only requires setting `AEROSIM_DATABASE_URL=postgresql+psycopg://...` without changing repository or service code.
- Core tables created in Phase 1:
  - `projects`: `id (UUID str)`, `name`, `drone_type`, `description`, `status (NOT_RUN | PASS | FAIL | WARNING)`, `thumbnail_data`, `created_at`, `updated_at`
  - `drone_models`: 1-to-1/many uploaded 3D model metadata (`file_name`, `file_format`, `file_path`, `file_size_bytes`, `vertex_count`, `face_count`, `bounding_box_json`, `estimated_volume_m3`, `scale_factor`)
  - `mesh_components`: child mesh nodes & semantic labels (`Frame`, `Front-left arm`, `Motor`, etc.)
  - `drone_parameters`: versioned/editable physical parameter sets (General, Structural, Motors, Propellers, Battery, Flight) + validation status
  - `simulation_runs`: execution timestamp, duration, overall status, config snapshot JSON, total/passed/failed/warning counts
  - `test_results`: individual test outcomes (`TEST_01`..`TEST_06`), numerical metrics JSON, thresholds, severity, failure explanation, recommendations, time-series JSON

---

## 3. Phased Delivery Plan

| Phase | Scope | Key Deliverables |
| --- | --- | --- |
| **Phase 1** | Application Foundation | Backend FastAPI + SQLAlchemy SQLite schema, Project CRUD + Dashboard APIs, Frontend React/Vite/Tailwind engineering shell, Dashboard, Projects registry, Settings |
| **Phase 2** | 3D Model Workspace | STL/OBJ/GLB/GLTF upload, Trimesh server geometry analysis, Three.js / R3F interactive viewport, camera presets, wireframe/axes/grid, mesh component labeling |
| **Phase 3** | Physical Configuration | Multi-section parameter forms (General, Structural, Motors, Propellers, Battery, Flight), SI unit validation, completeness gates, saved configurations |
| **Phase 4** | Core Engineering Calculations | Thrust/TWR, Battery endurance & voltage sag, Payload impact, Analytical/Beam FEM structural calculations + unit tests |
| **Phase 5** | Automated Testing & Flight Dynamics | 6-DOF quadcopter rigid-body ODE (SciPy), PID controller, wind/gust model, automated test orchestrator, Results dashboard & engineering charts |
| **Phase 6** | Structural Solver & Stress Data | 3D frame/arm FEM stress & deformation field generation (SciPy sparse solver + optional CalculiX `ccx` bridge), stress thresholds |
| **Phase 7** | 3D Failure Replay Engine | Time-synced 3D failure replay workspace (Structural fracture/deformation heatmap, Motor loss spinout, Wind instability, Battery sag drop, Payload overload) |
| **Phase 8** | Recommendations, Comparison & PDF Reports | Deterministic failure analysis & improvement advisor, multi-config comparison table, PDF engineering report generator with charts & snapshots |
| **Phase 9** | Integration & Hardening | End-to-end verification across sample 3D models, physics regression tests, performance & documentation |
