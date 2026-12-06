# Busly — OMIO-Clone-Intercity-Transport-App

![Vue 3](https://img.shields.io/badge/Vue-3.x-42b883?style=flat-square&logo=vue.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript)
![Docker](https://img.shields.io/badge/Docker-ready-2496ed?style=flat-square&logo=docker)
![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=flat-square&logo=node.js)

## Table of Contents

1. [Preview](#preview)
2. [Features](#features)
3. [Tech Stack](#tech-stack)
4. [Architecture Overview](#architecture-overview)
5. [Search Flow](#search-flow)
6. [Rule-based chat assistant](#rule-based-chat-assistant)
7. [Project Structure](#project-structure)
8. [Getting Started](#getting-started)
9. [Docker and Deployment](#docker-and-deployment)
10. [Deploying to Cloudflare](#deploying-to-cloudflare)
11. [Challenges and Solutions](#challenges-and-solutions)
12. [API Reference](#api-reference)
13. [Advanced Web Design course project](#advanced-web-design-course-project)

## Preview

Search for bus routes departing from Skopje to any city in Macedonia and beyond - with real carrier names, departure times, and prices.

<p float="left">
  <img src="assets/screenshot1.png" width="48%" />
  <img src="assets/screenshot2.png" width="48%" />
</p>

## Features

- **Bus route search** — search bus routes from Skopje to any city in Macedonia and beyond by destination, date, and number of passengers
- **Route recommendations** — each search surfaces three highlighted routes: the cheapest one-way fare, the next available departure, and the best return ticket option
- **Interactive map** — Leaflet-powered route visualization from Skopje to the selected destination, with OSRM routing
- **Rule-based chat assistant** — a rule-based chat widget that understands natural language questions about routes, including:
  - Next departure to a destination
  - Cheapest available fare
  - Earliest morning departure
  - Best return ticket option
  - Which carriers operate to a given city
  - All destinations served by a specific carrier
- **Fuzzy search** — the rule-based assistant tolerates typos, mixed scripts (Cyrillic/Latin), and partial matches using Damerau-Levenshtein distance, so queries like `охирд` or `ohrid` still resolve correctly
- **Carrier filtering** — filter results by transport company
- **Date slider** — quickly switch between days directly on the results page

## Tech Stack

| Layer            | Technology                                         |
| ---------------- | -------------------------------------------------- |
| Frontend         | Vue 3, TypeScript, Pinia, Vue Router, Tailwind CSS |
| Backend          | Node.js, Express, TypeScript                       |
| Map              | Leaflet + OSRM                                     |
| Data             | Scraped schedule data (Cheerio + Axios)            |
| Containerization | Docker + Docker Compose                            |
| Hosting          | Cloudflare Workers (static assets) + Hono          |

## Architecture Overview

The application follows a standard client-server architecture, with the Vue frontend and Express backend running as separate Docker containers that communicate over HTTP.

```
Browser
  └── Vue 3 Frontend (port 5173)
        ├── Pinia Store → GET /api/routes, /api/destinations, /api/carriers
        ├── ChatWidget → POST /chat/ask
        └── RouteMap → OSRM (external, for road routing)

Express Backend (port 3001)
  ├── server.ts → /api/* routes
  ├── chat.routes.ts → /chat/ask
  ├── filterRoutes.ts → query filtering logic
  └── scraped_data/bus_routes.json → static data source
```

When the user performs a search, the Vue frontend sends an HTTP request via the Pinia store to the Express backend. The backend reads from a pre-scraped JSON file, applies the requested filters, and returns the results. No database is involved — all data lives in a static JSON file that is populated once by the scraper.

The rule-based chat assistant follows the same pattern: the frontend sends the user's question to `POST /chat/ask`, the backend processes it using intent detection logic, and returns both a natural language answer and the matching routes.

The same flow works in production on Cloudflare: the Express server is replaced by a small Hono Worker (`worker/index.ts`) that reuses the same `filterRoutes` and `askruleBased` logic, and the built frontend is served as static assets from the same domain. See Deploying to Cloudflare.

Map routing is handled client-side. Once the user selects a route, the `RouteMap` component uses Leaflet to render the map and queries the public OSRM API to draw the road path from Skopje to the destination.

## Search Flow

The following steps describe what happens from the moment a user enters a destination to seeing results on screen.

1. **Input** — the user types a destination in the search form, selects a date, and chooses the number of passengers. The destination field uses an autocomplete list fetched from `GET /api/destinations` on page load.
2. **Navigation** — on submit, Vue Router redirects to `/results` with the search parameters encoded as query strings (`?to=ОХРИД&date=2026-05-08&p=1`).
3. **Store request** — `ResultsView` mounts and the Pinia store calls `GET /api/routes?to=ОХРИД`. The store sets `loading: true` while waiting.
4. **Backend filtering** — the Express server passes the query parameters to `filterRoutes()`, which filters the JSON data by destination, carrier, and optionally price range.
5. **Response** — the backend returns a JSON object with a `count` and a `routes` array. The store saves the routes and sets `loading: false`.
6. **Badge calculation** — the `useRouteBadges` composable runs over the returned routes and identifies three special routes: the cheapest fare, the next upcoming departure relative to the current time, and the best return ticket option. Each of these receives a badge that is displayed on its `RouteCard`.
7. **Map render** — the first route is automatically selected, and `RouteMap` fetches the road path from OSRM and renders it on a Leaflet map alongside the results list.
8. **Date switching** — the `DateSlider` component above the results allows the user to move to the next or previous day, which triggers a new store request with the updated date.

## Rule-based chat assistant

The rule-based chat assistant is intentionally built without any external APIs. It runs entirely on the backend using a keyword-based intent detection system written in TypeScript.

### How it works

When a question is submitted to `POST /chat/ask`, the backend processes it in four steps:

**1. Normalization** — the input text is passed through `normalizeText()`, which converts it to lowercase and strips diacritics. This ensures that queries work regardless of how the user types them (e.g. `Охрид`, `ОХРИД`, and `ohrid` are all treated the same).

**2. Intent detection** — `detectIntent()` scans the normalized text for Macedonian keywords and returns one of seven intents: `cheapest`, `next`, `earliest`, `return`, `carrier_list`, `carrier_routes`, `general`

**3. Route search** — `searchRoutes()` filters the route data by destination (if the city name appears in the question) and by carrier (if a carrier name is mentioned). It then sorts or filters the results according to the detected intent — for example, sorting by price for `cheapest`, or filtering by departure time for `next`.

**4. Answer formatting** — `formatAnswer()` takes the intent and the top matching route and constructs a human-readable response in Macedonian. If no routes are found, a fallback message is returned.

### Carrier-aware queries

The assistant can now resolve carrier-specific questions in two directions:

- **"Кои превозници возат до Охрид?"** — the `carrier_list` intent detects the city and returns all carriers that operate to that destination.
- **"До каде вози Галеб?"** — the `carrier_routes` intent detects the carrier name and returns all destinations it serves.
- **"Галеб Охрид следен автобус"** — a combined query: the assistant strips the carrier name from the input, detects the remaining city, and filters routes by both.

Carrier detection uses a longest-match-first strategy to avoid ambiguity — for example, `ГАЛЕБ ОХРИД` is correctly identified as the carrier `ГАЛЕБ ОХРИД` rather than treating `ОХРИД` as the destination.

### Fuzzy matching

Both city and carrier detection use fuzzy string matching based on **Damerau-Levenshtein distance** (`damLev`), which accounts for single-character insertions, deletions, substitutions, and transpositions. The allowed edit distance scales with word length (roughly 30–35% of the keyword length), so short words get a tighter threshold than long ones.

To prevent false positives, short words under 4 characters are excluded from fuzzy city matching entirely — this avoids common Macedonian words like `да` or `не` being misidentified as substrings of a destination or carrier name.

Carrier names are matched using a sliding window over the query tokens, with multi-word carriers evaluated word-by-word. Single-word carriers require a minimum length of 4 characters before fuzzy matching is attempted.

City names are matched whole-word first (via regex boundary check), with fuzzy fallback only if no exact match is found.

## Project Structure

```
OMIO-Clone-Intercity-Transport-App/
├── assets/                         # Images for README.md preview
├── backend/
│   ├── scraped_data/               # Scraped bus schedules and route data
│   ├── src/
│   │   ├── types/                  # Shared TypeScript interfaces/models
│   │   ├── chat/                     # Rule-based chat assistant logic and endpoints
│   │   ├── scraper/                # Web scraping functionality
│   │   └── server/                 # Express server setup and API routes
│   │
│   ├── utils/                      # Backend helper and filtering utilities
│   │   ├── normalize.ts            # Text normalization (lowercase, diacritics)
│   │   ├── fuzzy.ts                # Damerau-Levenshtein + fuzzyMatch helpers
│   │   └── intentKeywords.ts       # Keyword lists for intent detection
│   └── Dockerfile                  # Backend Docker configuration
│
├── frontend/
│   ├── public/                     # Static assets and images
│   ├── src/
│   │   ├── components/             # Reusable Vue UI components
│   │   ├── composables/            # Vue composable logic/hooks
│   │   ├── router/                 # Vue Router configuration
│   │   ├── stores/                 # Pinia state management
│   │   ├── types/                  # Shared frontend TypeScript types
│   │   ├── utils/                  # Frontend utility/helper functions
│   │   └── views/                  # Main application pages
│   │
│   └── Dockerfile                  # Frontend Docker configuration
│
├── worker/
│   └── index.ts                    # Hono API for Cloudflare (same logic as the Express server)
│
├── docker-compose.yaml             # Multi-container Docker setup
├── wrangler.jsonc                  # Cloudflare Workers deploy configuration
├── start.sh                        # Project startup script
└── README.md                       # Project documentation
```

## Getting Started

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running
- A terminal (Command Prompt, PowerShell, or Git Bash on Windows)

### 1. Clone the repository

```bash
git clone https://github.com/mrkskq/OMIO-Clone-Intercity-Transport-App
cd OMIO-Clone-Intercity-Transport-App
```

### 2. Start the application

```bash
bash start.sh
```

This will build both Docker images, start the containers, and serve the application.

### 3. Open in your browser

| Service     | URL                   |
| ----------- | --------------------- |
| Frontend    | http://localhost:5173 |
| Backend API | http://localhost:3001 |

### 4. Stop the application

```bash
docker-compose down
```

### Full reset (clears all cached data)

```bash
docker compose down --volumes --rmi all
docker compose up --build
```

Use this if the application behaves unexpectedly after code changes.

## Docker and Deployment

The application is fully containerized using Docker Compose. Two separate containers are defined — one for the frontend (Vite dev server) and one for the backend (Node.js + Express) — and they communicate over Docker's internal network.

The frontend container runs the Vite development server and exposes port `5173`. The backend container runs the compiled TypeScript Express server and exposes port `3001`. Both ports are mapped to the host machine, which means the browser can reach both services via `localhost`.

Docker Compose also manages named volumes for `node_modules` in both containers. This prevents the host machine's `node_modules` from being mounted into the container, which avoids platform-specific binary conflicts (particularly relevant on Windows and Apple Silicon).

Using Docker means the application requires no local Node.js installation and runs identically across operating systems.

## Deploying to Cloudflare
 
Besides Docker, the app can be hosted for free on Cloudflare. The built Vue app is served as static assets, and a small Worker handles the API on the same domain, so there are no CORS issues and no separate backend server to keep running.
 
### What was changed for Cloudflare
 
| Change | Why |
| ------ | --- |
| `worker/index.ts` (new) | Hono version of the Express API. It reuses `filterRoutes` and `askruleBased`, so the logic is identical. |
| `wrangler.jsonc` (new) | Tells Cloudflare where the Worker entry and the built frontend are. Only `/api/*` and `/chat/*` run the Worker; everything else is served as static files. |
| `backend/src/chat.ts` | Imports `bus_routes.json` instead of reading it with `fs` (Workers have no file system). `resolveJsonModule` was enabled in `backend/tsconfig.json`. |
| Frontend API calls | `http://localhost:3001` was replaced with relative paths (`/api`, `/chat/ask`). |
| `frontend/vite.config.ts` | Dev proxy forwards `/api` and `/chat` to `localhost:3001`, so local development with Docker works as before. |
| Background image | `./public/avtobuskaskopje.gif` became `/avtobuskaskopje.gif` (files from `public/` are served from the site root in the build). |
 
### wrangler.jsonc
 
```jsonc
{
  "name": "your-worker-name",
  "main": "worker/index.ts",
  "compatibility_date": "2026-12-01",
  "assets": {
    "directory": "./frontend/dist",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*", "/chat/*"]
  }
}
```
 
`not_found_handling: "single-page-application"` makes refreshing on `/results` work with Vue Router history mode. `name` must match the Worker name shown in the Cloudflare dashboard.
 
### Test locally before pushing
 
```bash
cd frontend
npm install
npm run build
cd ..
npx wrangler dev
```
 
Then open `http://localhost:8787`. No Cloudflare account is needed for this.
 
### Deploy
 
1. Push the repository to GitHub.
2. In the Cloudflare dashboard go to **Workers & Pages**, then **Create**, and connect the GitHub repository.
3. Use these settings:
 
| Setting | Value |
| ------- | ----- |
| Build command | `cd frontend && npm install && npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory | repository root |
 
Every push to the production branch triggers a new build and deploy automatically. If the build fails because of the Node version, add the environment variable `NODE_VERSION=20`.
 
### Updating the data
 
Run the scraper locally (`npm run scrape` in `backend/`), commit the new `backend/scraped_data/bus_routes.json` and push. The Worker bundles the JSON file, so a new deploy is what updates the data.

## Challenges and Solutions

### Handling Cyrillic text in search and filtering

Bus destinations in the scraped data are stored in Macedonian Cyrillic (`ОХРИД`, `БИТОЛА`). The rule-based assistant, however, needs to match user queries that may be typed in either Cyrillic or Latin script, in any casing, and with or without diacritics. The solution was a `normalizeText()` utility that lowercases the input and strips all diacritics before any comparison is made. This ensures that `Охрид`, `ОХРИД`, and `ohrid` all match the same routes.

### Inconsistent scraped data

Web scraping produces inconsistent results — some routes had missing prices, undefined carriers, or malformed departure times. A normalization pass was added to the scraper output to clean and validate each route before it is written to `bus_routes.json`. The backend also applies defensive checks (e.g. `r.returnPrice && r.returnPrice > 0`) before using optional fields.

### Badge conflicts in route recommendations

The `useRouteBadges` composable needed to assign three distinct badges without conflicts — the same route could theoretically qualify as both the cheapest and the next departure. The solution was to evaluate badges in priority order (`recommended` first, then `next`, then `cheapest`) and exclude already-assigned routes from subsequent checks using the `same()` comparator.

### Leaflet integration with Vue 3

Leaflet is not built for reactive frameworks and expects to control the DOM directly. Mounting a Leaflet map inside a Vue component required careful lifecycle management — the map is initialized inside `onMounted` and destroyed in `onUnmounted` to prevent memory leaks and duplicate map instances when the component re-renders.

### Disambiguating carriers from city names

Some carrier names contain city names (e.g. `ГАЛЕБ ОХРИД`), which caused the city detector to trigger before the carrier was identified. The solution was to run carrier detection first, strip the matched carrier tokens from the query, and only then run city detection on the remaining words. Carrier matching uses a longest-match-first strategy so that multi-word carrier names always win over their constituent city substrings.

### Preventing short-word false matches in fuzzy detection

Common short Macedonian words (`да`, `не`, `до`) were occasionally matching as fuzzy substrings of destination or carrier names. The fix was to enforce a minimum word length of 4 characters before any fuzzy comparison is attempted, which eliminated these false positives without affecting legitimate short city names that are caught by the exact whole-word match pass.

### No file system on Cloudflare Workers
The Express server read `bus_routes.json` with `fs.readFileSync`, which does not exist in the Workers runtime. The fix was to import the JSON as a module (`import busRoutesData from "../scraped_data/bus_routes.json"`) and enable `resolveJsonModule` in `tsconfig.json`. The bundler then includes the data in the Worker, and the Express backend still compiles and runs the same way.
 
### Background image broken in the production build
The CSS used `url("./public/avtobuskaskopje.gif")`, which works in the Vite dev server but not in `dist`, because files from `public/` are copied to the root of the build. Changing the path to `/avtobuskaskopje.gif` works in both development and production.
 
### Strict type check breaking the build
`npm run build` runs `vue-tsc` before Vite, so small issues that were harmless in development failed the whole deploy: an unused `ref` import in `RouteCard.vue`, and `ChatWidget.vue` missing `lang="ts"` (with an untyped `msgBox` ref). Fixing these made the build pass both locally and on Cloudflare.

## API Reference

| Method | Endpoint                                | Description                                   |
| ------ | --------------------------------------- | --------------------------------------------- |
| `GET`  | `/api/routes`                           | All routes (supports query filters)           |
| `GET`  | `/api/routes?to=ОХРИД`                  | Filter by destination                         |
| `GET`  | `/api/routes?carrier=КЛАСИК`            | Filter by carrier                             |
| `GET`  | `/api/routes?minPrice=200&maxPrice=800` | Filter by price range (MKD)                   |
| `GET`  | `/api/destinations`                     | All unique destinations                       |
| `GET`  | `/api/carriers`                         | All unique carriers                           |
| `POST` | `/chat/ask`                             | Rule-based chat assistant — accepts `{ question: string }` |

### Rule-based response shape

The `/chat/ask` endpoint returns a structured object, not just a plain string:

```json
{
  "answer": "Превозници за ОХРИД: ГАЛЕБ ОХРИД, КЛАСИК, ЕУРОЛИНИЈА",
  "detectedCarrier": null,
  "detectedCity": "ОХРИД",
  "routes": [...],
  "mode": "carrier_list"
}
```

The `mode` field indicates how the query was resolved and can be one of: `carrier_list`, `carrier_routes`, `carrier_city`, or `general`.

## Advanced Web Design course project

The goal of Busly is to simulate a modern intercity transport platform similar to OMIO, focused on bus transportation in Macedonia and nearby regions. The project combines frontend development, backend APIs, web scraping, Docker containerization, map visualization, and lightweight rule-based chat route assistance into a single full-stack application.
