# AeroSim — Virtual UAV Testing, Simulation & Failure Analysis Platform

AeroSim is a full-stack UAV engineering virtual testing laboratory built with React, TypeScript, Vite, Tailwind CSS, Three.js / React Three Fiber, Zustand, Recharts, FastAPI, NumPy, SciPy, Trimesh, ReportLab, Matplotlib, and SQLite (PostgreSQL-ready).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the complete module layout and physics/database design.

> **Disclaimer:** AeroSim provides engineering pre-screening simulations under documented mathematical assumptions. Simulated `PASS` results do **not** certify a real-world UAV as airworthy or flight-safe.

## Quick Start

### 1. Backend (FastAPI + SciPy + Trimesh + ReportLab)
```powershell
cd backend
uv sync
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
API docs: `http://127.0.0.1:8000/docs`

Run full backend test suite:
```powershell
cd backend
.venv\Scripts\python.exe -m pytest -v
```

### 2. Frontend (React + Vite + Tailwind + Three.js + Recharts)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```
Web UI: `http://localhost:5173`

## Sample 3D UAV Models
Ready-to-upload sample geometries are included in `samples/`:
- `samples/sample_quadcopter_assembly.glb` — 15-mesh quadcopter assembly (frame, 4 arms, 4 motors, 4 propellers, battery, payload) for multi-mesh inspection and component labeling.
- `samples/sample_single_frame.stl` — single-mesh watertight STL model demonstrating single-mesh geometry handling.
