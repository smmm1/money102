# Money102

Money102 is a private, single-owner file workspace with two interfaces:

- Desktop: a Windows 7-style browser desktop with Explorer and document applications.
- Mobile: a dedicated document-first interface for searching, browsing, uploading, and previewing files.

Both interfaces use the same account and, when the cloud file API is configured, the same server-side file library.

## Architecture

- The static frontend is built with Vite and deployed on Render.
- The existing Cloudflare Worker handles sign-in, session validation, sign-out, and authenticated file API requests.
- Cloudflare D1 stores the owner account, sessions, and file metadata.
- Cloudflare R2 stores uploaded file bytes. The bucket must remain private; the application serves files through authenticated Worker routes.
- Public sign-up is disabled.

## Cloud file API

The Worker exposes these authenticated routes:

- `GET /api/files` — list the signed-in user's files and folders.
- `POST /api/files` — create a folder.
- `POST /api/files/upload` — upload a file (maximum 50 MB per file).
- `GET /api/files/:id/content` — retrieve a file owned by the signed-in user.
- `PUT /api/files/:id/content` — replace file contents.
- `PATCH /api/files/:id` — rename, move, delete to Recycle Bin, or restore.
- `DELETE /api/files/:id` — permanently delete a file or an empty folder.

Every file query is scoped to the authenticated `user_id`. Object keys are namespaced by user ID. The R2 bucket must not be made public.

### Required Worker binding

The Worker needs an R2 bucket binding named `FILES_BUCKET`.

1. Create a private R2 bucket, for example `money102-files`.
2. In the Cloudflare dashboard, open the `money102-api` Worker settings.
3. Add an R2 Bucket binding with variable name `FILES_BUCKET` and select the private bucket.
4. Keep the existing `DB` D1 binding and `APP_ORIGIN` setting unchanged.
5. Deploy the updated Worker source from `workers/money102-api.js` and `workers/money102-files.js` only after reviewing the Preview build and approving the Worker release.

The Worker creates the `app_files` metadata table and its index on first request. This does not reset or alter existing account, session, or file records.

If `FILES_BUCKET` is not configured, the file API returns HTTP 503 and the browser keeps using its existing local data. No file is silently discarded.

## Existing local files

After a successful sign-in and once the cloud file API is available, the browser attempts to migrate locally stored user files and folders into the shared library. Built-in demo files and the Office test fixtures are excluded. Existing browser-local data is retained; this migration does not intentionally clear local storage.

## Configuration

Set `VITE_CLOUDFLARE_API_URL` to the existing Money102 Worker URL. The Render configuration currently points to:

`https://money102-api.s2mtha16.workers.dev`

## Local development

```sh
npm install
npm run test
npm run check
npm run build
npm run preview
```

## Release safety

Frontend changes and Worker source changes should be reviewed and tested in Preview first. Do not merge or deploy to Production without explicit approval. The R2 binding is infrastructure configuration and must be verified separately from the GitHub source changes.
