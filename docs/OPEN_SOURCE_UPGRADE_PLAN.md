# Backupmilky open-source upgrade plan

## Current architecture observed on `main`

- Frontend: Vite + React + TypeScript.
- API: Cloudflare Workers, with D1 metadata and Backblaze B2 object storage.
- Existing document libraries: `pdfjs-dist` (PDF), `exceljs` (XLSX), `mammoth` (DOCX extraction), and `dompurify` (HTML sanitization).
- Existing browser checks: Playwright-based Chromium harnesses for Excel and document previews.
- Uploads currently use a custom queue and `XMLHttpRequest`; the Worker enforces a 25 MiB limit and checks selected file signatures before accepting files.
- Unknown file formats are stored as opaque downloads rather than rendered inline.

## Guardrails

1. Preserve the current Pages + Workers + D1 + B2 architecture. Do not move this project to Render, Vercel, or Supabase.
2. Never change production bindings, databases, buckets, owner accounts, or stored objects as part of a library upgrade.
3. Integrate one capability at a time on a feature branch. Run build, unit tests, and browser tests before merging.
4. Treat file names and browser-provided MIME types as untrusted. Keep server-side size, signature, allowlist, ownership, and safe response-header checks.
5. Do not render uploaded HTML, SVG, or other active content as trusted same-origin markup.
6. Review each dependency's license, bundle size, Worker compatibility, maintenance status, and transitive dependencies before adoption.

## Recommended adoption by subsystem

| Subsystem | Candidate | Decision | Reason / constraints |
|---|---|---|---|
| PDF preview | Mozilla PDF.js | Keep; already installed | Already powers the PDF viewer. Improve tests, page navigation/search, memory cleanup, and large-file behavior before replacing it. |
| XLSX preview | exceljs-hardened 5.1.1 | Adopted on the feature branch, pinned exactly | Unofficial MIT fork of ExcelJS 4.4.0 with security fixes for prototype pollution, local file path traversal, CSV formula injection, decompression bombs, range expansion, and related dependency updates. Keep our Worker-side ZIP/XML preflight as defense in depth. The fork has no npm provenance and is maintained by a small volunteer effort, so review updates and retain a parser-replacement fallback. |
| Spreadsheet alternative | SheetJS Community Edition | Evaluate only for a measured gap | Do not add a second spreadsheet parser by default. Compare fidelity, license, bundle size, and current package provenance first. |
| DOCX preview | Mammoth | Keep with sanitization | Already extracts DOCX content. Continue sanitizing generated HTML with DOMPurify; add fixtures for tables, images, headers, footers, and hostile markup. |
| Rich-text editing | Tiptap | Evaluate for a separate editor | Useful for editing extracted text or new documents. It is not a lossless DOCX round-trip editor; do not imply that Word layout/styles will be preserved. |
| Upload interface | Uppy | Evaluate as a UI replacement | Could improve queue, drag/drop, progress, retry, and accessibility. Existing uploader already has a queue; prototype behind a feature branch and preserve the current API contract. |
| Resumable upload | tus protocol | Later architecture project | The current Worker endpoint accepts one multipart request and B2 integration is not yet proven end-to-end. True resume needs a chunk/session protocol and B2 multipart or temporary-part storage, plus cleanup and quota design. |
| File signature detection | file-type | Add tests before adoption | Can broaden magic-byte detection in a Worker-compatible way, but must complement—not replace—the current allowlist and macro/executable checks. Unknown files should remain download-only. |
| PDF operations | Stirling-PDF | Reference only for now | Strong feature reference, but its Java/container runtime cannot be deployed directly inside Cloudflare Workers. Requires a separately operated processing service. |
| OCR | Tesseract.js | Optional, on-demand phase | Browser-side OCR can avoid server upload of image content, but WASM/model downloads are large. Thai OCR needs dedicated language-model tests and a clear progress/cancel UX. |
| Malware scanning | ClamAV | Requires separate service | Cannot run as a normal Worker dependency. If adopted, scan quarantined objects in an isolated service before making them available for preview. |
| Secret scanning | Gitleaks | Added in PR | Detects accidentally committed credentials; does not scan uploaded user documents. |
| Static analysis | GitHub CodeQL | Added in PR | Adds JavaScript/TypeScript security analysis in CI. |
| Dependency updates | Dependabot | Added in PR | Proposes weekly npm and GitHub Actions updates; upgrades still require review and CI. |
| Browser regression | Playwright | Keep; already used | Extend real-browser tests for upload, auth, preview, mobile, and failure/retry behavior. |
| Unit tests | Node test runner initially | Added in PR | Keeps the regression suite lightweight without introducing another test framework. |

## Delivery phases

### Phase 1 — reliability and CI guardrails

- Preserve sessions on network, CORS, and 5xx errors; clear only on HTTP 401.
- Add regression tests for session classification.
- Run secret scanning and CodeQL.
- Enable Dependabot proposals.
- Keep all changes isolated in a pull request; no production deployment.

### Phase 2 — file validation and storage correctness

- Add unit tests for every accepted signature and extension mismatch.
- Test malformed and truncated PDF, PNG, JPEG, GIF, WebP, DOCX, and XLSX inputs.
- Add ZIP entry-count, decompressed-size, multipart-stream, and XLSX XML range safeguards before Office Open XML parsing.
- Reject oversized defined-name, merge, data-validation, drawing-anchor, and worksheet cell references before the spreadsheet parser can expand them.
- Add mocked B2 transaction tests for upload success and cleanup after metadata failure; keep live tests against a dedicated non-production B2 bucket outstanding.
- The feature branch pins `exceljs-hardened@5.1.1` and overrides its `archiver → readdir-glob → minimatch` path to `minimatch@11.0.11`. Latest CI `npm audit` totals are zero for both the full dependency tree and production-only dependencies. CI also fails on any future high/critical npm advisory. Do not use `npm audit fix --force` blindly.
- Verify D1 metadata and B2 object consistency; never use production objects as test fixtures.

### Phase 3 — upload resilience

- Measure current upload queue behavior before changing UI libraries.
- Prototype Uppy with the existing authenticated upload endpoint.
- Design resumable uploads separately; do not claim resume support until the Worker and B2 storage protocol both support it.
- Add tests for duplicate files, quota exhaustion, timeout, network interruption, retry, and partial queue failure.

### Phase 4 — preview and editing coverage

- Expand Excel and DOCX fixture coverage before adding another parser/editor.
- Add optional Tesseract.js OCR for scanned images/PDF pages, with Thai-language validation and explicit user initiation.
- Evaluate Tiptap for editable text content, with clear export-format limitations.
- Treat PDF conversion/merge/compression as a separate processing service decision, not a Worker bundle dependency.

### Phase 5 — operational hardening

- Add scheduled dependency/security review and vulnerability triage.
- Add load tests for concurrent uploads and large document listings.
- Add observability for request IDs, storage failures, cleanup failures, and preview failures without logging file contents or secrets.
- Add backup/restore drills and periodic D1-to-B2 consistency checks.

## Not included in this PR

- No additional runtime dependency was added by count: the existing `exceljs` dependency was replaced with pinned `exceljs-hardened@5.1.1`, with a scoped `minimatch@11.0.11` override.
- Worker upload validation changed on the feature branch, but no production Worker deployment, B2 signing change, D1 schema/data change, production secret change, or storage-object mutation was made.
- B2 upload/metadata transaction tests use mocks; live B2 end-to-end upload/download remains unverified.
- No new preview format is claimed as supported.
- `exceljs-hardened` is an unofficial fork with no npm provenance; its use is a reviewed risk trade-off, not an official upstream release. Keep it pinned and monitor its repository/security policy.
