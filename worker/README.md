# Phase 1 document API foundation

This folder contains the isolated document API module and D1 migration proposal for the personal archive. The frontend now also has a typed API client (`src/lib/document-api.ts`), a React state hook (`src/hooks/useDocuments.ts`), and a session-auth client (`src/lib/auth-api.ts`). These are integration foundations; the current `src/App.tsx` still uses sample data and is not yet wired to them.

## Current state

- `worker/index.js` is the proposed integrated Worker entrypoint. It preserves the existing authentication routes and delegates document routes to `worker/documents.js`.
- The existing deployed `money102-api` Worker still provides authentication only; the proposed entrypoint has not been uploaded.
- R2 is not enabled on the Cloudflare account yet. No bucket or R2 binding exists.
- The production D1 database has not been changed by this work.
- These files are not deployed. The existing authentication Worker remains unchanged.

## Planned bindings

- `DB`: existing production D1 database (already bound to `money102-api`).
- `DOCUMENTS`: private R2 bucket binding (not yet available).

## Integration contract

The existing Worker should call `handleDocumentRequest(request, env, user)` for `/api/documents...` routes after resolving the existing Bearer session. The helper returns `null` for unrelated paths. Keep the existing auth endpoints intact.

## Endpoints

- `GET /api/documents` — list active documents.
- `GET /api/documents?trash=1` — list trash.
- `POST /api/documents` — multipart upload, field `file`, max 25 MiB.
- `GET /api/documents/:id/content` — authenticated preview/download.
- `PATCH /api/documents/:id` — rename and/or pin.
- `DELETE /api/documents/:id` — soft-delete to trash for 30 days.
- `POST /api/documents/:id/restore` — restore from trash.
- `DELETE /api/documents/:id/permanent` — permanent delete; trash-only.

Every query is scoped by authenticated `owner_id`. R2 keys are generated server-side and private. No public bucket URLs or client-controlled object keys are used.

## Activation checklist

1. Enable R2 in the Cloudflare dashboard.
2. Create a private bucket and bind it to the Worker as `DOCUMENTS`.
3. Review and apply `migrations/0001_documents.sql` to the intended D1 database.
4. Integrate this module into the existing Worker without replacing auth behavior.
5. Test auth, upload, duplicate detection, preview, trash, restore, permanent deletion, and owner isolation in a preview environment.
6. Add a scheduled cleanup for expired trash records before claiming automatic 30-day purge. The current endpoint records `purge_at`; it does not yet run a scheduled purge.
7. Only after passing those checks, request approval before production deployment.
