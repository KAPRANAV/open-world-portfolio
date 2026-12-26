# 3D World Portfolio

An interactive 3D open-world developer portfolio for **K A Pranav**, built with React, TypeScript, Three.js, and Rapier3D physics. Explore a procedural forest valley with a river, wooden bridges, wildlife, and dynamic weather—either driving a 4×4 off-roader or flying as Iron Man—to visit five portfolio display zones.

## Features

- **Dual Exploration Modes**: Switch between a Rapier3D physics-driven **4×4 off-road car** (with tire tracks, surface particles, drifting, boost, headlights, and horn) and an **Iron Man flight rig**.
- **Five Interactive Portfolio Zones**: Visit forest valley displays for **About Me**, **My Projects**, **Technical Skills**, **Experience**, and **Contact Me**, each opening a centered, tabbed modal with live WebGL telemetry.
- **Interactive Forest Valley World Map**: Topographical relief canvas with river, bridges, contour lines, player position/heading marker, and click-to-route glowing ground navigation paths.
- **Dynamic Sky, Weather & Time of Day**: Six environment presets (`Day`, `Evening`, `Night`, `Snow`, `Rain`, `Sakura`), a 24-hour time-of-day scrubber, and optional auto-cycle.
- **Three Camera Modes**: Cycle between `isometric`, `chase`, and `cockpit` camera angles.
- **Animated Wildlife & Volumetric Effects**: Roaming 3D creatures (fox, T-Rex variants, river dragon, Godzilla, and Kurama) with procedural shader-based monster power effects.
- **Procedural Web Audio**: Zero-dependency Web Audio API sound engine for vehicle audio, surface noise, impacts, and horn (muted by default until toggled).
- **Draco-Compressed Asset Pipeline & Loading Screen**: Self-hosted Draco decoder (`/draco/`), parallel bounded-concurrency GLB loading queue with retries, and a progress-tracked startup loading screen.
- **Mobile & Touch Support**: On-screen touch controls for steering, driving pedals, turbo boost, and flight altitude, plus adaptive pixel ratio scaling.

## Tech Stack

- **UI & Framework**: React 19, TypeScript, Vite 8 (`vite-plugin-wasm`), Tailwind CSS 4, Motion, Lucide React
- **3D Rendering**: Three.js (WebGL2, self-hosted Draco decompression via `DRACOLoader` + `GLTFLoader`)
- **Physics**: `@dimforge/rapier3d` (WebAssembly)
- **Audio**: Web Audio API (procedural synthesis)

## Getting Started

### Prerequisites

- **Node.js** (with `npm`) or **Bun** (a `bun.lock` is also included)

### Install & Run Locally

```bash
npm install
npm run dev
```

The development server starts on `http://localhost:3000` (`vite --port=3000 --host=0.0.0.0`).

> **Note on `.env.example`:** No environment variables or API keys are required to run the app. Although `.env.example` and `package.json` retain template entries (`GEMINI_API_KEY`, `APP_URL`, `@google/genai`, `express`) from the initial scaffold, the current client-side application does not call the Gemini API or run an Express server.

### Available Scripts

| Script | Command | Description |
| --- | --- | --- |
| `dev` | `npm run dev` | Start the Vite dev server on port `3000` |
| `build` | `npm run build` | Build the production bundle to `dist/` |
| `preview` | `npm run preview` | Preview the production build locally |
| `lint` | `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `clean` | `npm run clean` | Remove `dist` and `server.js` (uses `rm -rf`) |

## Controls

| Key | 4×4 Car Mode | Iron Man Flight Mode |
| --- | --- | --- |
| `W` / `A` / `S` / `D` or Arrow Keys | Drive & steer | Fly & turn |
| `Space` | Handbrake / drift | Ascend (`Q` also ascends) |
| `Shift` | Turbo boost | Descend (`C` also descends) |
| `V` | Switch to Iron Man | Switch to 4×4 Car |
| `E` / `Enter` | Open active portfolio zone | Open active portfolio zone |
| `M` | Toggle Forest Valley World Map | Toggle Forest Valley World Map |
| `L` | Cycle headlights (`on` / `off` / `auto`) | — |
| `F` | Honk horn | — |
| `R` | Reset position | Reset position |
| `Esc` | Close active modal / map | Close active modal / map |

On touch devices (or when toggled from the top-right menu), on-screen directional and pedal controls appear automatically.

## Portfolio Zones

| Zone | Location | Contents |
| --- | --- | --- |
| **About Me** | Valley Entry Display | Profile summary, story, stats, and core principles |
| **My Projects** | Riverbend Showcase | Featured full-stack & AI projects (`StudyAI`, `RAG Application`) |
| **Technical Skills** | North Grove Display | Core stack, tools, live WebGL telemetry, and technical highlights |
| **Experience** | Ridge Overlook Display | Internships and hands-on training timeline |
| **Contact Me** | Riverside Contact Display | Direct email copy button and client-side message form |

> **Note:** The contact form currently displays a confirmation state client-side without a backend mail endpoint, and education/certification entries defined in `src/data/portfolioData.ts` are not yet rendered inside `PortfolioDrawer.tsx`.

## Project Structure

```text
├── public/
│   ├── draco/                  # Self-hosted Draco WASM/JS decoders
│   ├── scenery/                # Bridge/scenery GLB asset
│   ├── trees/                  # Draco/WebP compressed tree GLB models
│   ├── vehicle/                # 4x4 vehicle GLB model
│   ├── wildlife/               # Animated wildlife & creature GLB models
│   └── iron_man_fortnite.glb   # Iron Man character GLB model
├── src/
│   ├── components/
│   │   ├── LoadingScreen.tsx   # Full-screen asset loading progress UI
│   │   ├── MobileTouchPad.tsx  # Touch driving & flight controls
│   │   ├── PortfolioDrawer.tsx # Centered tabbed portfolio modal
│   │   ├── WorldHud.tsx        # Top-right HUD, menus, route banner & controls hint
│   │   └── WorldMapModal.tsx   # Hillshaded topographical map & routing modal
│   ├── data/
│   │   └── portfolioData.ts    # Profile, zones, projects, skills, experience & contact data
│   ├── engine/
│   │   ├── WorldEngine.ts      # Main Three.js loop, camera, lighting, sky & input controller
│   │   ├── assetQueue.ts       # Shared DRACOLoader, retry helper & concurrent GLB queue
│   │   ├── audio.ts            # Procedural Web Audio engine
│   │   ├── forestGenerator.ts  # Procedural valley, foliage, river & zone displays
│   │   ├── ironManModel.ts     # Iron Man GLB loader & flight rig
│   │   ├── monsterPowers.ts    # Volumetric GLSL shader effects for creatures
│   │   ├── navigation.ts       # Pathfinding & glowing ground route guide
│   │   ├── physics.ts          # Vehicle/flight movement & terrain/collision handling
│   │   ├── rapierCar.ts        # Rapier3D vehicle body & trimesh bridge physics
│   │   ├── terrain.ts          # Deterministic terrain heightmap, river, trails & bridges
│   │   ├── textures.ts         # Procedural canvas PBR textures
│   │   ├── tireTracks.ts       # Dynamic tire skid marks & trail ruts
│   │   ├── treeModels.ts       # Tree GLB loaders & normalization
│   │   ├── wildlife.ts         # Wildlife GLB loading, animation & AI movement
│   │   └── worldFeatures.ts    # Props, waterfalls & environmental details
│   ├── types/
│   │   └── portfolio.ts        # Shared TypeScript interfaces
│   ├── App.tsx                 # Top-level state & modal/HUD orchestration
│   ├── index.css               # Tailwind CSS v4 styles & loading screen animations
│   └── main.tsx                # React entry point
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Contact

- **K A Pranav** — Full Stack Developer
- Email: [kapranav011@gmail.com](mailto:kapranav011@gmail.com)
- GitHub: [github.com/KAPRANAV](https://github.com/KAPRANAV)
- LinkedIn: [linkedin.com/in/k-a-pranav-4613b7377](https://linkedin.com/in/k-a-pranav-4613b7377)
