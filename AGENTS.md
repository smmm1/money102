# Money102 repository guidance

## Current product scope

Money102 is being tested as a standalone application:
- The website must open directly to the Windows 2000 desktop shell; do not show a login or sign-out screen.
- Story data uses a temporary per-browser guest identity for this test phase.
- Keep the existing authentication API endpoints available for compatibility, but do not expose the login UI.
- Do not modify the M101 repository, project, Worker, D1 database, or configuration.
- Do not restore former savings, health, notes, split-bill, BBQ, simulation, or other modules unless explicitly requested.

## Infrastructure

- GitHub repository: `smmm1/money102`; use `main` as the integration branch.
- Static frontend: Cloudflare Pages project `back-up-mewkki` at `https://back-up-mewkki.pages.dev`.
- API: Cloudflare Worker `money102-api`; D1 binding remains the existing Money102 database.
- Deploy only through Cloudflare. Do not use Vercel, Render, or Supabase.

## Safety

- Do not delete or reset D1 data, owner accounts, password hashes, sessions, or stored records.
- Keep historical database migrations immutable; they may already be applied.
- Do not claim a build or deployment succeeded without checking its actual status.
