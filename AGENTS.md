# Repository guidance

## Current state

- The previous Windows 7 / Windows 2000 simulator, desktop shell, file manager, document viewers, and related UI have been removed.
- Keep the frontend as a clean Vite + React starting point until a new product direction is specified.
- Do not reintroduce old simulator components or features unless explicitly requested.

## Infrastructure

- Repository: `smmm1/money102`; use `main`.
- Static frontend: Cloudflare Pages project `back-up-mewkki` at `https://back-up-mewkki.pages.dev`.
- API: Cloudflare Worker `money102-api`; D1 binding remains the existing database.
- Deploy through Cloudflare Pages. Do not target Render, Vercel, or Supabase.

## Data safety

- Do not delete or reset D1 data, owner accounts, password hashes, sessions, or stored records.
- Keep historical database migrations immutable; they may already be applied.
- Do not claim a build or deployment succeeded without checking its actual status.
