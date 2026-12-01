# Ansai

[![CI](https://github.com/yoelcap/ansai/actions/workflows/ci.yml/badge.svg)](https://github.com/yoelcap/ansai/actions/workflows/ci.yml)

Ansai helps restaurants, bars and hotels answer their Google reviews. It drafts
a reply in the business's own tone and language with Claude. The owner edits
it if needed and approves it with one click, so nothing is published without a
human checking it. A dashboard turns the reviews into a few useful signals:
rating trend, pending replies and critical reviews.

**Live demo:** [www.ansai.app](https://www.ansai.app). Click **"Probar demo"**
(*Try demo*) to sign in to a sample restaurant, *Taberna El Faro*. No account
needed.

| Dashboard | Review + AI reply |
|---|---|
| ![Dashboard with KPIs, pending reviews and rule-based alerts](docs/images/dashboard.png) | ![Review slide-over with the AI-drafted reply](docs/images/reviews.png) |
| **Insights** | **Landing page** |
| ![Insights: rating evolution, stars and languages](docs/images/insights.png) | ![Landing page](docs/images/landing.png) |

## Features

- **AI-drafted replies** in the reviewer's language, following the business's
  tone settings: formality, length, signature, phrases to use and to avoid.
- **Review inbox:** filter by status, stars or text. Edit, approve or reject
  each reply, or add reviews by hand.
- **Dashboard:** average rating and its trend, pending replies (with 1-2★
  ones highlighted), response time, and alerts from simple rules. Examples:
  a 1-2★ review left unanswered for more than 48 h, or the weekly rating
  falling by 0.5 points or more.
- **Insights by period** (7 days to 1 year): rating evolution, star and
  language distribution, response rate and critical reviews.
- **5 interface languages:** Spanish, English, Dutch, French, German.
- **One-click public demo**, read-only for settings and reset every night.
- Email/password and Google sign-in, password reset, onboarding.

## Stack

Next.js 16 (App Router, React 19, TypeScript) · Tailwind CSS · Supabase (Auth,
Postgres, Row Level Security) · Anthropic Claude API · Recharts · Zod ·
Vitest · Playwright · GitHub Actions · Vercel

```mermaid
flowchart LR
    U["Browser"] -->|"HTTPS"| V

    subgraph V["Vercel"]
      P["proxy.ts<br/>session check on private routes"]
      N["Next.js 16<br/>pages + route handlers"]
      P --> N
    end

    U -->|"supabase-js + user JWT<br/>(reads/writes filtered by RLS)"| S
    N -->|"server client (user session)"| S
    N -->|"service role: quota ledger,<br/>demo login, onboarding"| S
    N -->|"Messages API"| A["Anthropic<br/>Claude Opus / Haiku"]

    subgraph S["Supabase"]
      AU["Auth"]
      PG[("Postgres<br/>+ RLS policies")]
    end

    GH["GitHub Actions"] -->|"demo reset · keepalive"| S
    GH -. "CI: tests run against a<br/>local Supabase, never this one" .-> CI["Local Supabase<br/>in the CI runner"]
```

## Technical decisions

- **Model chosen by review complexity.** Reviews of 1-2★, or longer than 400
  characters, go to the larger model (Claude Opus): that is where tone and
  empathy matter most. Everything else uses Claude Haiku, which is faster
  and much cheaper. Both model ids are environment variables, and the reply
  stores which model wrote it.
- **Row Level Security everywhere.** The browser talks to Postgres directly
  with the user's JWT, so every table has RLS policies scoped to the owner's
  businesses. The shared demo account is enforced as read-only for business,
  tone, profile and team. This happens in the database (a
  `private.is_demo_user()` check plus column-level grants), not only in the
  UI. A scripted audit checks cross-tenant isolation on every table, and the
  E2E suite sends the demo's forbidden writes straight to the API.
- **AI quotas with a ledger and an advisory lock.** Each generation claims a
  row in `ai_generations` through `claim_ai_generation()` *before* Anthropic
  is called, so a blocked request costs nothing. The function checks per-user
  per-minute and per-day limits (30 a day by default), a shared daily limit
  for the demo, and a global daily cap across all accounts, so signing up
  many accounts cannot multiply the spend. The demo always uses the small
  model.
  `pg_advisory_xact_lock` serialises concurrent claims for the same scope, so
  two parallel requests cannot both slip under the limit. If the check fails,
  the route returns 503 and no credits are spent.
- **CSP and security headers.** Content-Security-Policy (no third-party
  scripts except Cloudflare Turnstile, no framing, `form-action 'self'`),
  HSTS, `nosniff`, a strict `Referrer-Policy`, `Permissions-Policy` and COOP.
  Private routes are rejected on the server in `proxy.ts` by verifying the
  JWT. Every user-supplied redirect goes through one guard against open
  redirects. Cookie-authenticated POST routes check `Origin`/`Sec-Fetch-Site`
  against CSRF.
- **Prompt injection.** Review text and customer names are untrusted input.
  They only appear inside a `<review>` block that the model is told to treat
  as data, and closing-tag tricks are neutralised. The system prompt carries
  a canary: a reply that contains it, or echoes the instructions, is rejected
  and never saved. Covered by unit tests and a manual 6-attack eval against
  the real API.
- **i18n in 5 languages** with a lightweight React context and JSON
  dictionaries. A CI script fails the build if a key is missing in any
  language, if placeholders differ, or if the code uses a key that does not
  exist.
- **Keepalive and demo reset.** GitHub Actions runs a tiny query every 3 days
  so the free Supabase project is never paused. A nightly job restores the
  demo (40 reviews with dates relative to *now*, tone settings and
  credentials) through a SQL function that refuses to touch any business not
  flagged as the demo.

Full security review: [docs/SECURITY.md](docs/SECURITY.md).

## Testing

| Layer | What it covers |
|---|---|
| **Unit** (Vitest, 61 tests) | alert and KPI rules, insights maths, open-redirect guard, CSRF check, prompt construction and injection defences |
| **E2E** (Playwright, 36 tests) | demo login, auth and translated errors, redirects and open-redirect attempts (including a real PKCE code), review workflow, AI replies with Anthropic mocked over HTTP (model choice and 429 quota path), demo read-only in the UI **and** against RLS, language switch, mobile viewport |
| **Static** | ESLint, TypeScript, i18n key consistency across 5 locales |
| **Security scripts** | cross-tenant RLS audit (52 checks), prompt-injection eval |

E2E tests run the **production build** against a **local Supabase** (real
Postgres, Auth and RLS, migrations and seed). They never touch production and
need no secrets. CI runs everything on every push and uploads the Playwright
report when a test fails.

The test plan covers what is and isn't tested and why, and lists the real bugs
found along the way (symptom → cause → fix → test):
[docs/TEST-PLAN.md](docs/TEST-PLAN.md).

## Status

**Private beta.** Reading and publishing Google reviews is pending Google
Business Profile API approval; the demo uses sample data.

## Running locally

Requires Node 22 and Docker.

```bash
npm ci
npx supabase start         # local Postgres + Auth with migrations and demo seed
cp .env.local.example .env.local   # fill in the values printed by the command above
npm run dev
```

Details, hosted setup and scheduled jobs: [docs/SETUP.md](docs/SETUP.md).
Deployment: [docs/DEPLOY.md](docs/DEPLOY.md).

## Roadmap

- Google Business Profile integration: import reviews and publish approved
  replies.
- Team roles (owner / editor / viewer) on the existing `team_members` table.
- Billing with Stripe.
- Topic analysis of reviews (batched, cached), once there is enough real data
  to make it meaningful.
