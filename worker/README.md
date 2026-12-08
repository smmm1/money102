# Phase 1 document API foundation

This folder contains the isolated document API module and D1 migration proposal for the personal archive. The frontend now includes a session login screen and a live archive view (`src/DocumentArchive.tsx`), a typed API client (`src/lib/document-api.ts`), and a React state hook (`src/hooks/useDocuments.ts`). `src/App.tsx` now renders this live archive rather than the earlier sample-data screen. The Pages preview build currently still points to the existing `money102-api`; switch only the Pages Preview environment to `https://backupmilky-documents-preview-api.s2mtha16.workers.dev` after a test login is provisioned. Keep the Production environment unchanged.

## Current state

- `worker/index.js` is the proposed integrated Worker entrypoint. It preserves the existing authentication routes and delegates document routes to `worker/documents.js`.
- The existing deployed `money102-api` Worker still provides authentication only; it has not been modified.
- An isolated `backupmilky-documents-preview-api` Worker has been uploaded with the proposed entrypoint and the dedicated preview D1 binding. Its `workers.dev` subdomain is enabled. It has no R2 binding, and no test user has been provisioned, so authenticated end-to-end tests are still pending.
- R2 is not enabled on the Cloudflare account yet. No bucket or R2 binding exists.
- A dedicated empty preview D1 database `backupmilky-documents-preview` (`13c27f20-8bd3-4211-a901-bcf446197dc3`) has been created and the document metadata migration plus indexes have been applied there. It is separate from `money102-data` and `money102-preview-data`.
- The production D1 database `money102-data` has not been changed by this work.
- These files are not deployed. The existing authentication Worker remains unchanged.
- The frontend-to-API integration is committed on the feature branch. Pages build was successful for the frontend integration commit; the latest Worker cleanup changes still need a fresh build/runtime test. The currently deployed Worker still has auth routes only; document routes are not available until the proposed entrypoint is deployed.
- R2 is still unavailable, so the document endpoints will remain unavailable until the private bucket binding and D1 migration are prepared in a preview environment.

## Planned bindings

- `DB`: dedicated preview D1 database `backupmilky-documents-preview` for the preview Worker; production binding remains unchanged.
- `DOCUMENTS`: private R2 bucket binding (not yet available).
- `AUTH_DB`: not configured. The preview Worker currently uses the dedicated preview D1 for auth schema and document metadata; do not copy production credentials or sessions into it.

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
6. Configure a daily Cron Trigger for the Worker. The proposed Worker now includes a scheduled cleanup handler that deletes expired R2 objects and their metadata in batches; it has not been deployed or runtime-tested.
7. Only after passing those checks, request approval before production deployment.
