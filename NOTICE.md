# CrowdFlow Engine — Attribution & Third-Party Notices

Copyright 2026 Atharva Bhargava / CrowdFlow Engine (`src/constants/legalConfig.ts`)

This software includes open-source components and incorporates empirical pedestrian trajectory calibrations derived from public datasets under permissive licenses as listed below.

---

## 1. Empirical Pedestrian Dynamics Data Attribution (CC BY 4.0)

CrowdFlow Engine's neural residual calibration and empirical fundamental diagram benchmarks reference datasets published in the:

- **Pedestrian Dynamics Data Archive**: `https://ped.fz-juelich.de/da/`
- **Archive DOI**: `DOI: 10.34735/ped.da`
- **Maintainer**: Institute for Advanced Simulation — Civil Safety Research (IAS-7), Forschungszentrum Jülich GmbH
- **License**: Creative Commons Attribution 4.0 International (CC BY 4.0) — `https://creativecommons.org/licenses/by/4.0/`

### Primary Citation

Boltes, M., Holl, S., & Seyfried, A. (2020). *Data archive for exploring pedestrian dynamics and its application in dimensioning of facilities for multidirectional streams.* Collective Dynamics, 5, A28. `DOI: 10.17815/CD.2020.28` (`http://hdl.handle.net/2128/24641`).

### Trained Experiment Source Links

- `[TODO: Insert exact ped.fz-juelich.de/da/YearURL experiment links verified as CC BY 4.0]`
- `[TODO: Insert exact ped.fz-juelich.de/da/YearURL experiment links verified as CC BY 4.0]`
- `[TODO: Insert exact ped.fz-juelich.de/da/YearURL experiment links verified as CC BY 4.0]`

---

## 2. Third-Party Open-Source Software Notices

This workspace uses the following permissive open-source packages (MIT, BSD, Apache-2.0, ISC):

### Frontend & Simulation Client
- **React** & **React DOM** — MIT License
- **Three.js** — MIT License
- **@react-three/fiber** — MIT License
- **@react-three/drei** — MIT License
- **@react-three/postprocessing** & **postprocessing** — MIT License
- **onnxruntime-web** — MIT License
- **Zustand** — MIT License
- **Framer Motion** — MIT License
- **Lucide React** — ISC License
- **Tailwind CSS** — MIT License
- **Vite** — MIT License
- **TypeScript** — Apache-2.0 License
- **qrcode & @types/qrcode** — MIT License
- **Canvas Field Brief PNG & Print-to-PDF / jsPDF-free Export** — CrowdFlow outputs HTML Print-to-PDF (`window.print()`) and HTML5 `<canvas>` PNG briefs directly without GPL/AGPL PDF libraries. (If adding ReportLab [BSD-3-Clause] or jsPDF [MIT] later, retain respective copyright notices here.)

### Backend & Compute Services
- **FastAPI** — MIT License
- **Starlette** — BSD-3-Clause License
- **Pydantic** & **pydantic-core** — MIT License
- **Uvicorn** — BSD-3-Clause License
- **NumPy** — BSD-3-Clause License
- **OpenCV (opencv-python-headless)** — Apache-2.0 License
- **Pillow** — MIT-CMU License
- **argon2-cffi** — MIT License
- **cryptography** — Apache-2.0 OR BSD-3-Clause License
- **PyJWT** — MIT License
- **httpx** — BSD-3-Clause License
- **slowapi** — MIT License
- **python-multipart** — Apache-2.0 License
