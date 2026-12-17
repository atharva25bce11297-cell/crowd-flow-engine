# CrowdFlow Engine

**Inspect venue crowding before doors open.**  
An interactive 3D pedestrian dynamics & egress engineering workspace for architects, transit planners, and venue safety teams — featuring real-time Fruin LOS heatmaps, blocked-exit stress testing, deterministic A/B counterfactual comparison, and empirical calibration against Forschungszentrum Jülich pedestrian trajectory benchmarks.

> **Engineering Decision-Support Notice:** CrowdFlow Engine is a pre-design decision-support and spatial analysis tool. Outputs are statistical approximations and do not constitute certified life-safety approval, legal compliance sign-off, or a substitute for review by a licensed Fire Protection Engineer (FPE) or Authority Having Jurisdiction (AHJ).

---

## Architectural Overview

CrowdFlow Engine separates its **open-core browser workspace** (Apache-2.0) from optional **hosted Pro intelligence & persistence** services:

1. **Public B2B Product Site & Orthographic CAD Sandbox (`/`)**  
   Lightweight 2D HTML5 `<canvas>` orthographic drafting-paper simulation (`dt <= 0.033s`, 2 sub-steps per frame, hard circle-vs-AABB wall/baffle collision resolution) across three venue archetypes with live peak density (`ppl/m²`) and throughput (`ppl/min`) readouts.
2. **Blueprint Studio (`/app/studio`)**  
   Interactive CAD grid editor and blueprint auto-tracer with live `<2 ms` preflight throat-width analysis (`analyzeStructuralThroat`), perimeter enclosure checks, BFS exit reachability validation, and RSET vs. configurable ASET estimates.
3. **3D Architectural Maquette Twin (`/app/twin`)**  
   60 FPS Structure-of-Arrays (SoA) pedestrian solver (`Float32Array` zero-GC runtime) rendered on a Three.js / React Three Fiber daylight maquette (with optional Dark Studio mode), 4 floor lenses (Thermal, Crush, Flow, Catchment), Blocked-Exit Stress Tests, Marshal Beacons, and 8-neighbor Neural X-Ray inspection.
4. **Scenario Compare & Audit Dossiers (`/app/compare`, `/app/reports`)**  
   Side-by-side matched-seed A/B counterfactual evaluation, SVG floorplan thermal plates, and reproducible Print/PDF + Field Brief PNG exports.
5. **Zero-Trust FastAPI Backend (`backend/`)**  
   Argon2id password hashing, HttpOnly encrypted session cookies, strict Pydantic `extra="forbid"` schemas, server-side `PLAN_CATALOG` checkout (`Dodo Payments` USD & `Razorpay` INR/UPI), atomic `ON CONFLICT DO NOTHING` webhook deduplication, 5-stage Pillow blueprint upload quarantine, and entitlement-gated `/api/pro/*` routes.

---

## Local Quick-Start

### Frontend Workspace (Open Core)

```bash
npm install
npm run dev
```

Verify TypeScript, production bundle, and preset geometry connectivity:

```bash
npx tsc --noEmit
npm run build
npm run verify:presets
```

### Optional Backend API & Adversarial Security Suite

```bash
cd backend
uv sync   # or install dependencies from backend/pyproject.toml in a Python 3.11+ venv
uvicorn app.main:app --reload --port 8000
```

Run the 13-case OWASP & concurrency security test suite:

```bash
pytest backend/tests/test_security_adversarial.py -v
```

---

## Open-Source Core (Free) vs. Hosted Pro ($3/mo · ₹200/mo)

| Capability | Open-Source Core (Free · `$0` / `₹0`) | Hosted Pro (`$3/mo USD` · `₹200/mo INR`) |
| --- | --- | --- |
| **Physics Engine** | Analytical Social Force Model (SFM) | **FZ Jülich 50-D Neural SFM** (ONNX WASM SIMD) + live Neural X-Ray |
| **Active Simulated Agents** | Up to **500** simultaneous pedestrians | Up to **2,500** simultaneous pedestrians |
| **3D Twin & Floor Lenses** | Full 3D Maquette, 4 Floor Lenses, Blocked-Exit Stress Test, RSET/ASET S-Curve | Full 3D Maquette + Neural steering residuals |
| **Blueprint Authoring** | Manual CAD grid studio & all preset venues | Self-healing PNG/JPEG Blueprint Auto-Trace + unlimited cloud venues |
| **Optimization** | Local heuristics & manual barricades / beacons | Server-verified Topological Barrier Optimizer (160-tick rollout gate) |
| **Dossiers & Exports** | Watermarked Venue Brief PNG preview + 1 scenario/venue | Unlimited A/B Scenario comparisons & clean unwatermarked PDF/PNG Dossiers |
| **License & Source** | Apache-2.0 (`src/`) | Private model weights & hosted compute (private Pro API excluded from public repo) |

---

## Empirical Calibration & Attribution (CC BY 4.0)

CrowdFlow Engine's fundamental diagram benchmarks and neural residual calibrations reference empirical pedestrian trajectory data published by the **Institute for Advanced Simulation — Civil Safety Research (IAS-7), Forschungszentrum Jülich GmbH**:

- **Dataset Archive:** [Pedestrian Dynamics Data Archive](https://ped.fz-juelich.de/da/) (`DOI: 10.34735/ped.da`)
- **License:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- **Primary Paper Citation:**  
  Boltes, M., Holl, S., & Seyfried, A. (2020). *Data archive for exploring pedestrian dynamics and its application in dimensioning of facilities for multidirectional streams.* Collective Dynamics, 5, A28. `DOI: 10.17815/CD.2020.28` (`http://hdl.handle.net/2128/24641`).

See [`NOTICE.md`](./NOTICE.md) and [`LICENSE`](./LICENSE) for full third-party software notices and intellectual property boundaries.
