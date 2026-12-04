# Windows 2000 Web OS — Implementation Plan

## Goal

Turn the authenticated Money102 area into a browser-based Windows 2000-style personal computer. It must remain a website, work on desktop and mobile browsers, and keep document bytes on server-side persistent storage so the same files are available from different devices.

This is a web application that recreates the desktop interaction model; it is not a bootable operating system and does not run native Windows programs.

## Existing repository baseline (inspected 2026-12-04)

- Frontend: React 19, TypeScript, Vite 7.
- Hosting: Render Static, publishing `dist`; SPA fallback rewrites to `index.html`.
- Authentication: existing Cloudflare Worker endpoints, called by `src/CloudAuth.tsx`.
- Session/account persistence: existing Cloudflare D1 tables managed by the Worker.
- The desktop shell now opens without an application window; retired NEXUS story features and shortcuts have been removed.
- Build gate: Worker syntax check, Node tests, TypeScript check, Vite build, and static-routing verification.
- No object-storage binding or document-storage API is currently declared in the checked-in frontend configuration.
- Existing dependency list is deliberately small. No new dependency is introduced in this phase.

## Non-negotiable safety constraints

- Preserve sign-in, session validation, sign-out, the existing owner account, password hashes, and sessions.
- Keep public sign-up disabled.
- Do not reset, delete, or rewrite production D1 data.
- Keep historical SQL migrations immutable.
- Do not deploy to production as part of implementation phases without a separate explicit release decision.
- Work on `feature/windows2000-web-os`; merge to `main` only after review and verification.
- Do not add a storage service or new runtime dependency until its deployment bindings, persistence, access control, and operational cost are confirmed.

## Product behavior

- Desktop shell: classic Windows 2000 appearance, desktop icons, Start menu, bottom taskbar, system tray and clock.
- Explorer: This PC/My Computer, navigable folders, details/list view, search, selection and multi-selection.
- File operations: upload, download, copy, cut, paste, rename, delete/recycle, restore, Send To Desktop, and Properties.
- Window manager: open, focus, move, minimize, maximize, restore, close and taskbar switching.
- Document launchers: open supported formats in app-like windows; unsupported formats remain downloadable.
- Server persistence: document content is stored outside the browser and is authenticated per owner; browser storage is not the source of truth.
- Mobile: retain the desktop metaphor while providing touch-friendly controls and a usable viewport.

## Storage design decision to validate in Phase 4

Preferred direction: object storage (for example, Cloudflare R2) for file bytes, with D1 storing metadata, folder relationships, timestamps, MIME type, size, and object key. Every read/write must pass the existing authenticated Worker and enforce the owner boundary. Never expose public object URLs as the default access path.

Before implementation, confirm account bindings, bucket availability, upload-size limits, CORS, backup/retention expectations, and cost. If R2 is unavailable, stop and present viable alternatives rather than silently storing files in browser IndexedDB or ephemeral Render storage.

## Document support policy

- PDF: embedded viewer.
- DOC/DOCX, XLS/XLSX/CSV, PPT/PPTX: browser-side rendering or safe preview conversion, subject to tested format coverage and dependency/license review.
- Images and text: native browser preview where safe.
- Legacy/unsupported formats: show file properties and offer download.
- Previewing must not silently modify the original file. Editing office documents is not promised by the initial reader scope.

## Delivery phases

1. **Discovery and safe foundation (this phase):** inspect repository and deployment assumptions; record architecture and constraints; create isolated feature branch; do not change production behavior.
2. **Desktop shell:** implement classic desktop, icons, Start menu, taskbar and clock behind the existing authenticated gate.
3. **Explorer and virtual filesystem model:** folders, navigation, search, selection, context menus and file-operation state model using mock data first.
4. **Persistent file service:** implement authenticated metadata and object storage APIs only after storage binding and limits are verified; connect real uploads/downloads and recycle behavior.
5. **Document viewers:** implement and test PDF, Office, image and text previews with graceful unsupported-file fallback.
6. **Window manager and responsive interaction:** complete window lifecycle, drag/resize, focus, taskbar switching, keyboard and touch behavior.
7. **Verification and release readiness:** run repository build/tests, end-to-end file/auth checks, security checks and deployment preview checks; production release remains a separate decision.

## Phase 1 exit criteria

- Existing architecture and safety constraints are documented.
- A dedicated feature branch exists, leaving `main` unchanged.
- No production data, authentication behavior, or deployment configuration has been modified.
- Before Phase 2, agree on any remaining visual details only if they materially affect implementation; otherwise use the classic Windows 2000 defaults already discussed.
