# RK800 Supabase backend

**Deployment status:** Supabase project **mobile AI** (organization **Mobile ai**, region `ap-south-1`, ref `alkggokjreszgfpxxrgo`) is selected for this source project. Migrations `202611110001_rk800_backend.sql` and `202611140001_advisor_hardening.sql` are applied. Five Edge Functions are deployed and `ACTIVE`. This repository documents their source; live authenticated behavior, OAuth, RLS isolation, and provider use remain unverified.

## Contents

- `migrations/202611110001_rk800_backend.sql`: normalized user records, exact profile constraints, role/audit/credential tables, RLS, rate-limit and aggregate RPCs.
- `migrations/202611140001_advisor_hardening.sql`: explicit browser-role denies on service-only tables, invoker-only `is_admin()`, and foreign-key indexes.
- `functions/`: caller-authenticated Edge Functions for admin user listing, command interpretation, Groq credential lifecycle, aggregate analytics, and self-deletion.
- `tests/`: offline JavaScript policy and source-structure tests; the optional SQL RLS test requires a disposable local Supabase stack.
- `config.toml`: local Supabase CLI settings. Every function performs its own JWT validation; gateway JWT verification is disabled so unauthenticated requests receive the function's explicit 401 response.

## Environment and secrets

Configure these variable names in Edge Function secrets (or the deployment environment). `supabase/.env.example` intentionally contains names only.

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — trusted Edge Function use only; never put in an APK or browser bundle.
- `GROQ_KEY_ENCRYPTION_KEY` — base64 encoding of a randomly generated 32-byte key; this secret is required for AES-256-GCM encrypt/decrypt and must be stored only as an Edge Function secret. Back it up securely; rotating it requires a planned credential re-encryption.
- `APP_ALLOWED_ORIGIN` — exact HTTPS dashboard origin, with no path. Configure this before browser calls; an unset value emits `Access-Control-Allow-Origin: null`.

For the selected project, the project-specific `APP_ALLOWED_ORIGIN` and `GROQ_KEY_ENCRYPTION_KEY` have not been configured. No Groq API key is available/configured. Do not set or ship any key values in this repository. The Groq API key is submitted by an administrator only to `groq-key` over TLS, tested in memory, and encrypted/persisted only after a successful provider check. No candidate ciphertext is staged. There is no plaintext key status/read endpoint. Function errors and telemetry are sanitized. The application never logs request bodies, transcripts, API keys, or provider response bodies.

## Schema and data boundaries

`profiles` contains full name, date of birth, and one of exactly `Top`, `Bottom`, `Gay`, `Walmart Bag`, `Chipkali`, `Attack Helicopter`. It has no age column. A trigger requires a confirmed Google provider identity for insert/update. `user_preferences` and `assistant_settings` are separate per-user tables; assistant setting constraints preserve the four built-in/custom names and exactly three activation methods. User tables use owner-keyed RLS. Admin status does not grant direct SQL access to private records: privileged reads are narrowly exposed through server functions.

`assistant_history` and `command_logs` contain operation/action categories and outcomes only. Do not add prompts, transcripts, message bodies, gallery content, or arbitrary model output to either table. `admin_audit_logs` stores only actor (nullable), a constrained event category, outcome, and timestamp. Account-deletion audit is non-identifying. Groq credential ciphertext, nonce, and command-rate state are inaccessible to `anon` and `authenticated` roles; only service-role functions handle them. Candidate keys exist only in the trusted function's request memory during validation.

## Local setup and deployment

1. Install the Supabase CLI and Deno separately; neither is bundled here. Start a disposable local Supabase stack, then apply migrations locally with `supabase db reset` from the repository root. The two migrations listed above have already been applied to the selected remote project through authorized provisioning. Do not apply future changes to that live project without explicit review and authorization.
2. Enable Google as the intended Supabase Auth provider and require provider email confirmation. Google OAuth is not configured in the selected project yet; the database profile trigger independently rejects unconfirmed or non-Google accounts.
3. Set Edge Function secret **names** above in the local/deployment secret manager. Generate the AES key outside source control. Never place secrets in `.env.example` or commit local `.env` files.
4. Assign the first administrator using an owner-controlled SQL session after the person has signed in with Google and verified their email. Resolve the real UUID from the Auth console; no admin role has been assigned yet. Do not use an email string or credential in source. Example, replacing both UUID placeholders only in that controlled SQL session:

   ```sql
   begin;
   insert into public.admin_roles (user_id, role, granted_by)
   values ('<VERIFIED_GOOGLE_AUTH_USER_UUID>'::uuid, 'admin', '<OWNER_AUTH_USER_UUID>'::uuid);
   insert into public.admin_audit_logs (actor_id, action_category, outcome)
   values ('<OWNER_AUTH_USER_UUID>'::uuid, 'admin_role_granted', 'succeeded');
   commit;
   ```

   Never expose service-role credentials in the dashboard or Android client. Do not add a password backdoor or client-controlled admin flag.
5. All five functions are deployed: `admin-users`, `admin-analytics`, `assistant-command`, `groq-key`, and `delete-account`. Unauthenticated POST probes to each returned HTTP 401 `unauthorized`. This confirms the unauthenticated boundary only; authenticated authorization, non-admin 403 behavior, and function business paths remain unverified. Configure `APP_ALLOWED_ORIGIN` to the exact dashboard origin before browser calls. Authenticated callers must send a Supabase access token in the bearer header; privileged functions independently check `admin_roles` server-side and return 403 for non-admin users.

## Function contracts

All endpoints accept JSON by `POST` (plus CORS preflight). All return generic errors without key/provider detail.

- `admin-users`: `{ "page": 1, "pageSize": 50, "search": "" }`; page is bounded and `pageSize` is 1–100. Returns `{ users, total, page, pageSize }`, where each user contains only `id`, `full_name`, Google-confirmed `email` (otherwise `null`), `created_at`, `status`, and `email_verified`. Search scans at most 100 Auth Admin pages (10,000 rows) before returning a bounded-scope error; non-search pagination retrieves only the requested page. It records a minimal `users_listed` audit event.
- `assistant-command`: `{ "request_id": "UUID", "transcript": "..." }`; accepts at most 2,000 characters, applies a database-atomic 20-per-user-per-minute rate limit before any Groq call, and returns one action from a closed typed allowlist. The transcript is sent to Groq only for interpretation and is never stored/logged. The Android client must validate again and independently confirm consequential actions; this endpoint does not execute actions or return code.
- `groq-key`: `{ "action": "status" }` returns `{ configured, valid, lastTestedAt, model, availableModels, usage: { requests, errors } }`; `{ "action": "replace", "candidate": "..." }` tests the submitted key in memory and encrypts/promotes it only after the provider validates it. No temporary candidate ciphertext is persisted; an invalid candidate or unavailable provider leaves the previous working credential untouched. `{ "action": "select-model", "model": "..." }` accepts only a model returned by Groq for the configured key. Provider-management requests share the atomic per-user 20-per-minute backend limit and are rejected before provider calls when over limit. Credential/model updates and their required audit events are committed together in service-only database RPCs. No response includes a key.
- `admin-analytics`: accepts `{ "action": "overview" }` or `{ "action": "activity" }`; both return the dashboard's aggregate camelCase overview contract (user totals, 30-day registrations, command/feature/API/error counts, registration series, and service states), never row-level command details.
- `delete-account`: `{ "confirm": "DELETE" }`; requires a valid caller JWT with `auth_time` no older than five minutes. The Auth Admin deletion cascades private rows and invalidates sessions, then emits a non-identifying audit record. Clients must obtain recent Google reauthentication before retrying.

The assistant action output is an untrusted proposal. Current action names: `open_app`, `open_instagram`, `call_contact`, `set_alarm`, `open_gallery`, `find_photos`, `instagram_next_reel`, `instagram_previous_reel`, `share_current_reel`, `navigate_back`, `navigate_home`. The allowlist rejects extra keys and malformed argument types; there is no arbitrary-code action.

## Tests and limits

Run the offline suite from the repository root:

```sh
node --test supabase/tests/*.test.mjs
```

The offline backend suite currently passes 9/9. The Supabase security advisor has no current lints; the performance advisor reports five informational unused-index notices on the empty project. `supabase/tests/rls_isolation.sql` is an integration assertion script for a disposable local Supabase database, not for shared/production data. It has not been run without a local PostgreSQL/Supabase environment. Live authenticated Edge Function behavior, Google OAuth, non-admin denial, Supabase Admin API field/pagination behavior, Groq connectivity/key lifecycle, account deletion against Auth, and database RLS isolation remain unverified.
