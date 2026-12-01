# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # dev server (Turbopack)
npm run build        # production build
npm run lint         # ESLint (flat config, eslint.config.mjs). `next lint` no longer exists in Next 16
npm run typecheck    # next typegen && tsc --noEmit
npm test             # Vitest unit tests (tests/unit)
npm run check:i18n   # same keys in the 5 locales, placeholders match, used keys exist
npm run test:e2e     # Playwright (tests/e2e). Needs `npx supabase start` first
npm run test:rls     # cross-tenant RLS audit against the project in .env.local (manual)
npm run db:seed      # create/reset the demo account (scripts/reset-demo.ts)
```

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit, i18n, build and E2E on every push. Before committing: typecheck + build + unit tests green.

**Windows note:** run Vitest/Playwright from a shell whose cwd is `C:\…` (uppercase drive). With `c:\…` Vite loads two copies of Vitest and every suite fails with "Cannot read properties of undefined (reading 'config')".

## Environment

`.env.local` (see `.env.local.example`): `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only), `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL_COMPLEX` / `ANTHROPIC_MODEL_SIMPLE`, `AI_USER_MINUTE_LIMIT` (5), `AI_USER_DAILY_LIMIT` (30), `AI_DEMO_DAILY_LIMIT` (20), `AI_GLOBAL_DAILY_LIMIT` (200, all non-demo accounts), `DEMO_USER_EMAIL` / `DEMO_USER_PASSWORD`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.

## Project overview

**Ansai**: SaaS for HoReCa businesses (restaurants, bars, hotels) to answer Google reviews with AI. Private beta, deployed on Vercel at https://www.ansai.app (`ansai.app` redirects to `www`). Google Business Profile import/publish is pending API approval; reviews are added manually or come from the demo seed. Stripe is not integrated.

## Architecture

### App Router

```
app/
├── page.tsx, demo/, terms/, privacy/          public
├── login/ signup/ forgot-password/ reset-password/   auth pages (AuthLayout, translated with t())
├── auth/callback/route.ts    exchanges the PKCE code; ?next= goes through safeNextPath()
├── onboarding/               single step → POST /api/complete-onboarding
├── (private)/layout.tsx      TranslationProvider + AppShell for everything below
│   ├── dashboard/  reviews/  insights/
│   └── settings/   layout.tsx (tab bar) + business, tone, integrations, team, billing, account
└── api/
    ├── responses/generate/route.ts   AI reply (see below)
    ├── demo/login/route.ts           one-click demo sign-in (POST form, CSRF-checked)
    └── complete-onboarding/route.ts  creates the default business (service role)
```

`proxy.ts` (Next 16's middleware) rejects private routes without a valid session on the server (`getClaims()` verifies the JWT) and redirects to `/login?redirect=<path>`. The `AppShell` client redirect is only a fallback. Data access is protected independently by RLS.

### Auth

- `lib/supabase-client.ts`: browser client, module-level singleton. `lib/supabase-server.ts`: server client with `cookies()` (always `getAll`/`setAll`). `lib/supabase-admin.ts`: service role, server only.
- `lib/auth/useAuth.ts` returns `{ user, profile, business, loading, login, signup, logout, resetPassword, updatePassword }`. `business` is fetched by `user_id`; `business.id` scopes every query; `business.is_demo` flags the demo.
- Never `await` a Supabase call inside `onAuthStateChange`: supabase-js holds its auth lock there and the call deadlocks. Defer with `setTimeout(…, 0)`.
- Supabase triggers (do not touch): `on_auth_user_created` creates the `profiles` row; `updated_at` triggers on all tables.
- Every user-supplied redirect (`?redirect=`, `?next=`) must go through `safeNextPath()` (`lib/safe-redirect.ts`).

### Data and analytics

- Shared UI types: `lib/types.ts` (`Review`, `Metric`, `DashboardMetrics`, `Period`, `InsightsData`, …). There is no mock data; every private screen reads Supabase.
- KPI/chart/alert/insights logic lives in pure functions in `lib/analytics/` (`dashboard.ts`, `insights.ts`, `reviews.ts`), unit-tested in `tests/unit/analytics.test.ts`. Pages fetch rows and call these.
- `responses.review_id` is UNIQUE, so PostgREST embeds `responses` as an **object** (not an array). Use `firstResponse()`.
- DB review statuses: `pending | approved | rejected | published`, mapped in the UI to `pending | responded | ignored`. A review is "answered" when `approved` or `published`.
- Dashboard alerts are rules (`ALERT_RULES` in `lib/analytics/dashboard.ts`): 1-2★ pending > 48 h, new 1-2★ pending, weekly average change ≥ 0.5 (≥ 2 reviews per week), pending > 7 days.

### AI reply generation (`app/api/responses/generate/route.ts`)

1. CSRF check, Zod body validation, `getUser()`.
2. Review + business (explicit ownership check besides RLS).
3. `claim_ai_generation()` (service role, migrations 0005 + 0007): checks per-user, demo and global quotas and writes the `ai_generations` ledger row under `pg_advisory_xact_lock`. Runs *before* Anthropic; fails closed (503).
4. Tone config (optional, defaults for every field) → `lib/ai/buildPrompt.ts` (untrusted review text fenced in `<review>`, system-prompt canary).
5. Model: `ANTHROPIC_MODEL_COMPLEX` for ≤ 2★ or text > 400 chars, else `ANTHROPIC_MODEL_SIMPLE`. The demo always uses `ANTHROPIC_MODEL_SIMPLE`. One retry.
6. Output checks (empty, refusal, prompt leak) → `generation_failed`; else upsert into `responses` (`onConflict: review_id`).

`responses.model_used` must match `^claude-[a-z0-9.-]+$` (CHECK).

### Demo account

One business with `is_demo = true` (*Taberna El Faro*). Visitors sign in via `/api/demo/login` (magic-link token minted server-side). Settings (business, tone, profile, team) are read-only both in the UI (`DemoReadOnlyNote`, disabled fieldsets) and in the DB (`private.is_demo_user()` in RLS + column grants, migration 0006). Reviews can be changed. `public.reset_demo_data()` restores it; run by `supabase/seed.sql` locally and daily (04:00 UTC) by the `reset-demo` GitHub Action in production.

### i18n

`lib/i18n.tsx`: `TranslationProvider` + `useTranslation()` → `{ t, locale, setLocale }`. Locales `es` (default), `en`, `nl`, `fr`, `de` in `locales/*.json`. Locale stored in `localStorage["ansai-locale"]`; `<html lang>` is kept in sync. Add every new key to all 5 files (`npm run check:i18n` enforces it). For strings with links, use `renderTags()` (`lib/rich-text.tsx`).

### Other patterns

- `lib/hooks/usePendingCount.ts`: `AppShell` provides `refreshPendingCount()`; call it after review status changes.
- `lib/hooks/useToast.ts`: `toast.success/error/warning/info` (provider in the root layout).
- Always check `{ error }` on Supabase writes and show `app.reviews.actionError` instead of a success toast.
- `lib/utils.ts` `cn()`; `lib/constants.ts` `CONTACT_EMAIL`.

## Testing

- **Unit** (`tests/unit/`, Vitest, node env): pure functions only.
- **E2E** (`tests/e2e/`, Playwright): runs the production build (or `next dev` with `E2E_DEV=1`) on port 3100 against the **local** Supabase; `tests/e2e/env.ts` refuses non-local hosts. Each test creates its own owner via `createOwner()` (service role). Anthropic is replaced by `tests/e2e/mock-anthropic.mjs` through `ANTHROPIC_BASE_URL`. Use `data-testid` / accessible names; scope `getByRole("alert")` (Next's route announcer is also an alert).
- README screenshots: `SCREENSHOTS=1 npx playwright test --project=screenshots`.
- Full plan, coverage gaps and bug log: `docs/TEST-PLAN.md`. Security review: `docs/SECURITY.md`.

## Database

Migrations in `supabase/migrations/` (0001 baseline, 0002 fixes, 0003 RLS, 0004 demo, 0005 demo guards + AI ledger, 0006 security, 0007 global AI cap). Never edit an applied migration; add a new one. Show the SQL to the owner before applying anything to production.

## Design system

- Palette (`tailwind.config.ts`): `cream`/`cream-dark` backgrounds, `paper` cards, `forest` (primary, positive), `terra` (alerts, negative), `gold` (stars), `ink`/`ink-soft` text, `muted`, `line`. No blue SaaS look.
- Fonts: `font-serif` (Fraunces) headings, `font-sans` (Inter) body.
- Utilities (`globals.css`): `.container-x`, `.btn-primary`, `.btn-ghost`, `.section-eyebrow`, `.display-serif`.
- Recharts `ResponsiveContainer` needs a parent with an explicit pixel height.
- Icons: `lucide-react`.
