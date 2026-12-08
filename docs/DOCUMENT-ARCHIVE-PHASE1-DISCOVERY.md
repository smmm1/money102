# Document Archive — Phase 1 Discovery

**Date:** 2026-12-08  
**Repository:** `smmm1/money102`  
**Production site:** `https://back-up-mewkki.pages.dev`  
**Production branch:** `main`  
**Discovery branch:** `feature/document-archive-phase1-discovery`

## Phase 1 purpose

Inspect the current frontend, Cloudflare Pages deployment, Worker, D1 databases, and file-storage availability before implementing the document archive. This phase is discovery and safe foundation only. It does not change production behavior or production data.

## Confirmed architecture

### Frontend and deployment

- GitHub repository: `smmm1/money102`.
- Cloudflare Pages project: `back-up-mewkki`.
- Pages is connected to GitHub repository `smmm1/money102`, with `main` as the production branch.
- Build command: `npm run build`; output directory: `dist`.
- Latest observed production deployment was successful and was built from commit `d3ba35421bee43f9e9042ddbe81f980e04cbd7ea`.
- Pages project reports `uses_functions: false`; the frontend is currently a static Vite SPA.
- Both production and preview Pages environment configurations set `VITE_CLOUDFLARE_API_URL` to `https://money102-api.s2mtha16.workers.dev`.

### Frontend code state

- Stack: React 19, TypeScript, Vite 7, Tailwind CSS 4.
- `src/App.tsx` currently returns `null`.
- `src/index.css` contains only minimal global styles.
- No document archive UI, upload flow, preview UI, document routes, or document API client exists in the current tree.
- The current `main` branch is intentionally a clean starting point after removal of the Windows 7 / Windows 2000 simulator.

### Worker and authentication

- Existing API Worker: `money102-api`.
- Worker settings show a D1 binding named `DB` pointing to database `money102-data`.
- Worker source in the repository currently implements authentication/session endpoints only:
  - `GET /health`
  - `POST /api/auth/signup` (disabled)
  - `POST /api/auth/signin`
  - `GET /api/auth/me`
  - `POST /api/auth/logout`
- No document metadata, upload, download, preview, trash, restore, or storage endpoints are present in the checked-in Worker source.
- Worker settings also contain an `APP_ORIGIN` plain-text binding with the legacy value `https://money102.onrender.com`. This is noted for later compatibility review; do not change it during discovery.
- A secret binding exists in Worker settings. Its value is intentionally not read or recorded.

### D1 state

- Production D1 binding `DB` points to `money102-data` (`0af52b75-09ca-4fbe-aab7-d406688303c2`).
- Read-only inspection of production `sqlite_master` found the application tables:
  - `app_users`
  - `app_sessions`
  - `auth_rate_limits`
  - `schema_migrations`
- No document metadata table or file index exists in the production database at discovery time.
- A separate database named `money102-preview-data` exists. Read-only schema inspection found legacy simulator tables there, including `simulator_memories`, `simulator_world_archive`, and `simulator_worlds`, plus auth/app-state tables.
- Production and preview D1 are distinct databases. Do not point the new archive at the preview database or delete legacy preview tables as part of this project.
- No SQL was written and no rows were modified during discovery.

### File storage

- The Worker settings currently show a D1 binding but no R2 binding.
- Cloudflare's R2 bucket-list endpoint reports that R2 must first be enabled for this account. Therefore no R2 bucket inventory could be verified.
- File storage is **not yet configured or approved**. R2 remains a candidate, not an implemented or confirmed storage backend.
- Do not store document bytes in browser local storage, IndexedDB, or ephemeral Pages/Worker memory as a substitute for persistent server-side object storage.

## Existing safeguards to preserve

- Keep the existing owner account, password hashes, sessions, and authentication behavior.
- Keep public sign-up disabled.
- Keep production D1 data unchanged.
- Keep historical migrations immutable; previously applied migrations must not be rewritten.
- Do not introduce a document table or storage binding until the storage and ownership design is reviewed.
- Do not deploy to production without a separate explicit release approval.
- Build and test changes on the discovery branch first.

## Phase 1 findings and decisions

| Area | Discovery result | Status |
| --- | --- | --- |
| Repository and production Pages project | Confirmed match | Verified |
| Frontend baseline | Empty React shell | Verified |
| Pages deployment | Static Vite SPA, latest production deploy succeeded | Verified |
| Existing Worker | Authentication/session API only in checked-in source | Verified |
| Production D1 binding | `money102-data` | Verified |
| Production document schema | No document table found | Verified |
| Preview D1 | Separate DB with legacy simulator tables | Verified |
| R2 availability | R2 not enabled for the account; bucket inventory unavailable | Blocked / unresolved |
| Document upload and preview APIs | Not present | Not built |
| Document storage provider | Not selected or configured | Pending decision |
| User quota and file-size limits | Proposed in product spec; not verified against platform config | Pending decision |

## Recommended next phase boundary

Before implementing real uploads, confirm the storage provider and enablement, storage limits/cost, allowed file types, maximum file size, quota policy, and deletion/retention semantics. Once approved, design a private object-storage bucket with D1 metadata and Worker-enforced owner authorization. Keep object keys private and issue authenticated, short-lived access rather than exposing public object URLs.

The frontend can be designed independently against mock document records while these infrastructure decisions are pending, but real file upload must wait for the storage path to be configured and tested.

## Verification limitations

- This report records repository and Cloudflare configuration/schema observations from 2026-12-08.
- No production account data was read beyond schema metadata.
- No live upload, preview, download, restore, or permanent-delete behavior exists to test.
- A successful Pages deployment verifies the current static build/deploy pipeline only; it does not verify future document functionality.
