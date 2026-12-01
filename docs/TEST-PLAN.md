# Test plan

How Ansai is tested: what is covered, what is deliberately not, how to run
each layer, and the real bugs the tests were written for.

## 1. Strategy at a glance

| Layer | Tool | Count | Runs in CI | What it protects |
|---|---|---|---|---|
| Static checks | ESLint, `tsc` | whole repo | ✅ | type errors, React/Next pitfalls |
| i18n consistency | `scripts/check-i18n.mjs` | 521 keys × 5 locales | ✅ | missing/extra keys, empty strings, mismatched `{placeholders}`, keys used in code but missing in `es.json` |
| Unit | Vitest | 61 tests | ✅ | pure logic: KPI/alert/insight rules, open-redirect guard, CSRF check, prompt building and injection defences, rich-text rendering |
| End-to-end | Playwright + local Supabase | 36 tests | ✅ | real user flows through the production build, real Postgres/RLS/Auth |
| RLS audit | `scripts/security-rls-check.ts` | 52 checks | ❌ manual | cross-tenant isolation on every table, anon access, demo write lock |
| Prompt-injection eval | `scripts/eval-prompt-injection.ts` | 6 attacks | ❌ manual (costs credits) | the model does not follow instructions hidden in reviews |

The pyramid is intentional: business rules are tested as pure functions
(fast, exhaustive edge cases), and E2E tests cover the flows where the risk is
in the integration (auth cookies, RLS, redirects, the AI route), not every
branch of every rule.

## 2. Environments and test data

- **E2E never runs against production.** `tests/e2e/env.ts` reads the
  connection details from `npx supabase status` and refuses any host that is
  not `localhost`/`127.0.0.1`. The app under test is built with those values
  and every variable it reads is set explicitly, so nothing leaks in from a
  developer's `.env.local`.
- **Isolation:** each test creates its own user + business + reviews through
  the service role (`createOwner()` in `tests/e2e/helpers.ts`). Tests do not
  share mutable data, so they run in parallel and in any order.
- **Global setup** deletes users from previous runs, empties the AI ledger and
  restores the demo business with `reset_demo_data()`.
- **Anthropic is mocked at the HTTP level.** The AI call happens on the
  server, where the browser cannot intercept it, so the E2E server points
  `ANTHROPIC_BASE_URL` at `tests/e2e/mock-anthropic.mjs`. The mock records
  which model was requested, so tests can assert the model-selection rule.
  CI spends no credits and needs no secrets.
- **Email:** the local Supabase delivers auth emails to Mailpit; the
  open-redirect test reads the password-reset link from Mailpit's API.

## 3. What is tested

### End-to-end (`tests/e2e/`)

| Area | Spec | Cases |
|---|---|---|
| Landing + demo | `landing-demo.spec.ts` | landing returns 200; "Probar demo" → *Taberna El Faro* dashboard with demo banner and rule-based alerts; the beta form continues to sign-up with the email pre-filled |
| Auth | `auth.spec.ts` | valid login; wrong password shows the translated error (ES and EN); account menu links; logout clears the session |
| Redirects | `redirects.spec.ts` | private route → `/login?redirect=…` → back to the same route after login; `/login?redirect=` with `//evil.com`, `https://evil.com`, `/\evil.com`; `/auth/callback?next=https://evil.com` with an invalid code **and with a genuine PKCE code** (real reset email) |
| Reviews | `reviews.spec.ts` | filter by status, stars and text; edit the reply in the slide-over (persisted); approve; reject; a failed save shows an error (Supabase 500 simulated); approve disabled without a reply |
| Manual reviews + AI | `ai.spec.ts` | form validation (nothing inserted); 1★ review → reply generated with the **complex** model; generate a missing reply → **simple** model; daily quota exhausted → HTTP 429 `user_daily_limit` + message in the UI, nothing stored |
| Demo read-only | `demo-readonly.spec.ts` | business, tone and account settings disabled in the UI; the same updates sent straight to PostgREST with the demo session are rejected by RLS / column grants and the data is unchanged |
| Dashboard / Insights | `dashboard.spec.ts` | new account empty states; KPIs and alerts computed from the account's reviews (incl. response time); Insights lists real 1-2★ reviews; 375 px viewport has no horizontal scroll and the mobile menu opens |
| i18n | `i18n.spec.ts` | switching ES → EN → NL changes the UI and `<html lang>`, and survives a reload |
| AI cost controls | `ai-limits.spec.ts` | the demo uses the small model even for 1★; `claim_ai_generation` enforces the global daily cap for non-demo accounts only; the UI message for that cap |
| DB constraints | `db-constraints.spec.ts` | `responses.model_used` rejects non-Claude ids, accepts Claude ids and NULL |

### Unit (`tests/unit/`)

- `analytics.test.ts`: every alert rule and its thresholds (48 h overdue,
  new critical, weekly ±0.5 with ≥2 reviews per week, stale > 7 days), KPI
  maths, 30-day chart window, insights period comparison (rating, counts,
  response rate in pp, response time where *lower is better*), star and
  language buckets, critical-review list, both PostgREST embed shapes.
- `safe-redirect.test.ts`: 14 internal and malicious targets (protocol-relative,
  backslash, userinfo, `javascript:`, control characters).
- `http.test.ts`: CSRF guard (`Origin` / `Sec-Fetch-Site`).
- `build-prompt.test.ts`: model selection, review text fenced as data,
  sanitising, system-prompt leak detection.
- `rich-text.test.ts`: tag rendering for translated legal text.

## 4. What is not tested, and why

| Not covered | Why | Mitigation |
|---|---|---|
| Google OAuth login | Google's consent screen cannot be automated reliably and blocks bots | manual check after each auth change; the callback route itself is E2E-tested with email PKCE codes |
| Cloudflare Turnstile | disabled in the local stack (no site key) | Cloudflare test keys documented in `.env.local.example`; manual check on production |
| Real AI reply quality | non-deterministic and costs credits | `npm run eval:injection` (manual, 6 attacks); output checks in the route are unit-tested |
| Email delivery (Resend SMTP) | not configured yet | Mailpit covers the auth flows locally |
| Firefox / WebKit | time budget; the app uses no browser-specific APIs | one line in `playwright.config.ts` to add them |
| Visual regression | low value at this size, high maintenance | README screenshots are regenerated with Playwright |
| Load / performance | single-tenant beta traffic | Supabase and Vercel dashboards |
| Google Business Profile import/publish | API access pending approval | out of scope until the integration exists |
| Billing | Stripe not integrated | — |

## 5. How to run

```bash
# Static + unit (no services needed)
npm run lint
npm run typecheck
npm test
npm run check:i18n

# End-to-end (needs Docker)
npx supabase start          # local stack: migrations + supabase/seed.sql
npx playwright install chromium
npm run test:e2e            # builds the app against the local stack and runs 36 tests
npx playwright show-report  # HTML report, traces and videos of failures
E2E_DEV=1 npm run test:e2e  # faster iteration with `next dev` (less faithful)

# Manual security checks (read the script header first: they create and delete users)
npm run test:rls -- --demo  # against the project in .env.local
npm run eval:injection      # spends Anthropic credits

# README screenshots
SCREENSHOTS=1 npx playwright test --project=screenshots
```

**CI** (`.github/workflows/ci.yml`) runs on every push and pull request in two
parallel jobs: *checks* (lint, typecheck, unit, i18n, build) and *e2e* (local
Supabase in the runner + Playwright). If an E2E test fails, the HTML report,
traces, screenshots and videos are uploaded as the `playwright-report`
artifact.

## 6. Real bugs found

Each row is a bug that reached the code, how it showed up, and the test that
now guards it.

| # | Symptom | Root cause | Fix | Test that covers it |
|---|---|---|---|---|
| 1 | After login or a token refresh the app sometimes stayed on the loading spinner forever | `useAuth` awaited a Supabase query inside the `onAuthStateChange` callback; supabase-js still holds its auth lock there, so the query waited on the lock that was waiting on the callback (deadlock) | defer the profile/business fetch with `setTimeout(…, 0)` (`0b02408`) | every E2E test logs in through the real UI; a deadlock fails them on timeout |
| 2 | Model ids like `claude-haiku-4-5-20251001` were stored although the CHECK "only allowed" two values | `model_used = ANY (ARRAY[…, NULL])`: a non-matching value yields NULL, and CHECK only rejects `false` (audit A-02) | pattern CHECK `model_used ~ '^claude-[a-z0-9.-]+$'` in `0002` | `db-constraints.spec.ts` |
| 3 | `/auth/callback?next=@evil.com` and `/login?redirect=//evil.com` sent users to another site after login | the target was concatenated to the origin / passed to the router without validation (S-04, S-05) | `safeNextPath()` on every user-supplied redirect (`8a67c69`) | `safe-redirect.test.ts`, `redirects.spec.ts` (incl. a genuine auth code) |
| 4 | A demo visitor could rename *Taberna El Faro*, change its tone signature and profile, visible to the next visitor | the shared demo user had normal owner permissions (S-01) | UI lock + RLS `private.is_demo_user()` + column grants (`0006`) | `demo-readonly.spec.ts` (UI and direct API), `test:rls --demo` |
| 5 | Dashboard "avg. response time" was always "—" and pending cards never showed the AI reply | `responses.review_id` is UNIQUE, so PostgREST embeds it as an **object**; the code read `responses[0]` | `firstResponse()` accepts both shapes | `analytics.test.ts`, `dashboard.spec.ts` (expects `3.0h`) |
| 6 | Insights response rate was inflated and count changes read "+3.0" | drafts counted as answered; integer diffs formatted with one decimal | count approved/published only; integer formatting | `analytics.test.ts` |
| 7 | Login errors (and all auth pages) were in Spanish whatever the language | strings hardcoded although `auth.*` keys existed in 5 locales | pages use `t()`; Supabase errors mapped to keys | `auth.spec.ts` (ES + EN) |
| 8 | After "Generate reply" the panel stayed empty until closed and reopened | the slide-over draft only re-synced when the review **id** changed | re-sync when the reply text changes | `ai.spec.ts` |
| 9 | A review without a reply could be "approved" with an empty answer, and there was no way to generate one from the panel | no empty state in the slide-over | "Generate reply" empty state; approve disabled without text | `reviews.spec.ts`, `ai.spec.ts` |
| 10 | Approve/reject showed a success toast even when the database refused the write | Supabase `{ error }` results were ignored | check every write; error toast; review stays pending | `reviews.spec.ts` (500 simulated with `page.route`) |
| 11 | Account menu "Profile" / "Settings" did nothing; `<html lang>` stayed `es` | click handlers only closed the menu; lang never updated | navigate; sync `lang` on locale change | `auth.spec.ts`, `i18n.spec.ts` |
| 12 | `npm run test:rls` reported PASS while the database was down | any error, including HTTP 503 "schema cache", counted as "access denied" | 5xx / `PGRST002` now fail the check | manual run (the script is the test) |
| 13 | `npm run lint` failed: "next lint" does not exist | Next 16 removed `next lint`; the repo had no ESLint config at all | flat `eslint.config.mjs`; fixed the errors it surfaced (internal `<a>` links causing full reloads, a component re-created on every render, an `any`) | CI *checks* job |
| 14 | The landing "request beta access" form said "you're on the list" but nobody ever received the email | it only wrote to the visitor's own `localStorage` | continue to `/signup` with the email pre-filled | `landing-demo.spec.ts` |
| 15 | Login occasionally stayed on "Signing in…" | `router.push()` immediately followed by `router.refresh()`; the refresh could win the race | full navigation to the validated destination | every E2E login (seen intermittently before the fix) |

## 7. Known issues and limitations

- **Windows + Vitest:** when VS Code opens the folder as `c:\…` (lowercase
  drive), Vite loads two copies of Vitest and every suite fails with
  `Cannot read properties of undefined (reading 'config')`. Run tests from a
  shell whose working directory is `C:\…`. CI (Linux) is unaffected.
- **Local Postgres crash during `test:rls`:** against the local image
  (`supabase/postgres 17.6.1.111`), the full RLS script makes a Postgres
  backend crash (SIGSEGV) on a specific sequence of requests on one pooled
  connection, ending at the "move own review into another tenant" UPDATE. The
  same statement alone, through psql or PostgREST, is correctly rejected by
  RLS, and the script passes 52/52 against the hosted project. Until the image
  is upgraded and this is re-checked, `test:rls` stays a manual check against
  a hosted project and is not part of CI.
- **Lint warnings:** 25 warnings remain from `eslint-plugin-react-hooks` v7
  rules written for the React Compiler (not enabled here). They are
  intentionally warnings, not errors; see `eslint.config.mjs`.
- **E2E covers Chromium only** (see §4).
