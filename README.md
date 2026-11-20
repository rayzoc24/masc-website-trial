# MASC Website (Maths & Applied Sciences Club, APSIT)

A full-stack club management and public-facing platform for the **Maths & Applied Sciences Club (MASC)** at APSIT for managing **blogs, events, team roster, attendance, and member engagement**.

The project is split into two independent applications:

```text
.
├── client/     # Next.js 16 frontend application
│   └── README.md
│
└── server/     # Express 5 backend API
    └── README.md
```

## Project Structure

| Directory           | Description                     |
| ------------------- | ------------------------------- |
| [/client](./client) | Next.js 16 frontend application |
| [/server](./server) | Express 5 backend API           |

---

## What's New & Design System Refinements

1. **Per-Team Dynamic Accent Palette**:
   * Introduces `--accent` token defaulting to **MASC Red** (`#E5383B` dark / `#C62828` light).
   * 9 team roles on the Team page override `--accent` (Founders: Gold, Core/Dev: Ice Blue, Research: Teal, Management: Violet, Documentation: Green, Media: Rose, Design: Orchid, Publicity: Apricot).
   * Automatically darkened in Light Mode via `color-mix` for **WCAG AA** accessibility.
2. **Interactive Target Cursor**:
   * Restored square bracket cursor `[ · ]` with crosshair center dot.
   * Auto-detects Light/Dark mode (white in dark, black in light).
   * Features bounding-box framing when hovering over interactive cards, buttons, and links.
   * Native cursor leak prevention and touch-device disabling.
3. **Atmospheric Canvas Starfield & Telescope**:
   * Sized with `window.devicePixelRatio` for razor-sharp rendering on high-DPI/Windows scaled monitors.
   * Dynamic telescope tracking mouse movement with volumetric cone lighting and star flare illumination.
   * Minimalist **"M" Constellation** Easter egg visible at the telescope's resting position (~-142°).
4. **"Blog of the Month" Gold Feature Section**:
   * Uses dedicated gold feature tokens (`--feature`, `--feature-bg`, `--feature-line`, `--feature-text`, `--feature-glow`).
   * Flat, WCAG AA compliant light theme (`#8A6212` on `#F8F1DF`).
   * Featured card with hover lift `translateY(-4px)` and gold border transition.
5. **Site-Wide Typography Consistency**:
   * Headings, navigation, tabs, labels, and buttons consistently use **Orbitron** (`font-display`).
   * Long reading passages use **Inter** (`font-body`).
   * Serif (`Times New Roman`) is preserved exclusively for the hero wordmark.
6. **Frontend Offline Fallbacks**:
   * Ships with sample featured blog (*The Geometry of Space-Time*) and sample event (*How AI Solves a Rubik's Cube*).
   * Enables immediate frontend testing without requiring active MongoDB or Express instances.
   * Fixed event card button layout to prevent truncation on `aspect-[3/4]` containers.
   * Safely handled `error.response?.data?.message` calls to prevent Next.js dev error overlays.

---

## Detailed Documentation

* **[Frontend (client/README.md)](./client/README.md)**: Routing, state management, components, styling, and environment variables.
* **[Backend (server/README.md)](./server/README.md)**: API endpoints, authentication, MongoDB schemas, and file storage.

---

## Getting Started

### Prerequisites
- Node.js 18+ or [Bun](https://bun.sh/)
- npm / bun

### Client Setup

```bash
cd client
npm install
npm run dev
```

Frontend runs on `http://localhost:3000`.

### Server Setup

```bash
cd server
bun install
bun run dev
```

Backend runs on `http://localhost:8080`.

---

## `MADE BY SHREE BAVACHIKAR`

> _Hey, stranger. Keep going. You're doing better than you think._

[GitHub Repositories](https://github.com/ssb-shree?tab=repositories)  
[LinkedIn Profile](https://www.linkedin.com/in/shree-bavachikar-a16493375/)
