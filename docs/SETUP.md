# RK800 setup and verification

RK800 is organized as one source workspace with three connected components: `dashboard/` is the React/TypeScript administrator client, `android/` is the native Kotlin/Jetpack Compose client, and `supabase/` contains PostgreSQL migrations and Edge Functions. No WebView or client-side service-role access is used. The selected Supabase project is **mobile AI** in organization **Mobile ai**, region `ap-south-1`, ref `alkggokjreszgfpxxrgo`. Its schema migrations are applied and all five Edge Functions are deployed. This does not mean OAuth, authenticated integration, provider credentials, Android compilation, or an APK is complete.

## Dashboard

Use Node.js and the package manager pinned in the root `package.json` (`pnpm@11.25.0`). From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm dev
```

For client integration, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `dashboard/.env.local` from the selected project's API settings. Use the project URL and a non-disabled anon or publishable key; these client values are intentionally public. Keep `.env.local` untracked. The dashboard displays an explicit backend-unconfigured state until both values are present. Never put the service-role key, Groq key, or encryption key in a Vite variable or browser bundle.

Google OAuth is not configured in the selected Supabase project. Sign-in stays unavailable until the provider and redirect settings below are saved. Administrator access requires an owner-controlled role assignment to a verified Google user; no shared password or client-side role override is supported. Dashboard privileged views call role-checked Edge Functions. The dedicated `admin-users` function uses Supabase Admin API access on the server, returns a bounded allowlist, and paginates results.

### Google OAuth setup

1. In Google Cloud Console, configure the OAuth consent screen and create an OAuth client for a web application. Add this authorized redirect URI to the client:

   ```text
   https://alkggokjreszgfpxxrgo.supabase.co/auth/v1/callback
   ```

2. In Supabase **Authentication → Sign In / Providers → Google**, enable Google and enter the client ID and client secret. Keep the secret in Supabase provider settings; never commit it or place it in the dashboard or Android client.
3. In Supabase **Authentication → URL Configuration**, set the Site URL to the active dashboard origin. Add `<dashboard-origin>/admin` and `app.rk800://auth/callback` to the redirect URL allowlist. The dashboard requests `window.location.origin + /admin`; the Preview origin can change when its runtime is replaced, so use the current origin from Webdev configuration.
4. Test a sign-in with a real, verified Google account. Only after that account exists in Supabase Auth can an owner grant its Auth UUID the `admin` role using the controlled SQL bootstrap below.

## Supabase backend

Read [`supabase/README.md`](../supabase/README.md) for the schema, RLS boundaries, function contracts, local testing and administrator bootstrap. Migrations `202611110001_rk800_backend.sql` and `202611140001_advisor_hardening.sql` have been applied to the selected project. The Supabase CLI is not linked/configured in this workspace; avoid applying future changes to the live project without explicit review and authorization.

The five functions `admin-users`, `admin-analytics`, `assistant-command`, `groq-key`, and `delete-account` are deployed and `ACTIVE`. Unauthenticated POST probes to all five returned HTTP 401 with `unauthorized`. Supabase security advisors currently report no lints. The performance advisor reports five informational unused-index notices on the otherwise empty project; they are not treated as a security failure. Authenticated authorization, non-admin denial, RLS isolation, and real provider behavior have not been tested.

Configure Edge Function secrets through the selected Supabase secret manager. Names are listed in `supabase/.env.example`. `SUPABASE_SERVICE_ROLE_KEY` and `GROQ_KEY_ENCRYPTION_KEY` are backend-only. The project-specific `APP_ALLOWED_ORIGIN` and 32-byte base64 `GROQ_KEY_ENCRYPTION_KEY` have not been configured. Generate the AES-256-GCM encryption key outside the repository (for example, `openssl rand -base64 32`), store it only in Edge Function secrets, and keep a separately secured recovery copy. Set `APP_ALLOWED_ORIGIN` to the exact HTTPS origin serving the dashboard before browser function calls. Never commit secret values or local environment files. No Groq API key is available/configured.

After a verified administrator signs in with Google, grant the `admin` role through an owner-controlled SQL session using that user's Auth UUID; the example is in `supabase/README.md`. The Groq credential is entered from the admin dashboard and tested by a protected Edge Function before the encrypted value is promoted. Invalid candidates do not replace an existing valid key. Do not expose or log key material.

## Android client

The Android client is native Kotlin/Jetpack Compose. A genuine Gradle 8.9 wrapper is included. The build requires JDK 17 or later and Android SDK Platform 35. In `android/`, configure only the public Supabase project URL and anon/publishable key as Gradle properties or environment variables, then run:

```sh
./gradlew :core:test
./gradlew testDebugUnitTest assembleDebug
```

The app also needs Google OAuth configured in Supabase with `app.rk800://auth/callback` allowed in the project's Auth redirect URLs. Do not put service-role, Groq, or encryption secrets in the Android client. If configuration is absent, authentication is explicitly unavailable; there is no demo login or hardcoded administrator password.

A successful debug build should produce `android/app/build/outputs/apk/debug/app-debug.apk`. Do not call a file an APK or report a build as successful unless the Gradle task completes and the resulting APK is present and verified. Release signing is separate and requires owner-managed signing material; do not commit keystores or passwords.

## Implemented boundaries and open work

The dashboard UI and its browser-safe Supabase client are implemented and buildable. The Supabase schema and function source have offline policy/source tests. The Android source includes Compose routes, a typed command safety policy, DOB/date logic, permission-aware gallery queries and fail-closed Instagram semantic-node controls. Reel navigation requires a Reel-specific video/player marker plus a playback control from the current accessibility tree; a generic “Reels” tab alone is rejected. These source components do not make the end-to-end product complete.

The Android app currently has no bundled wake-word detector, no continuous or post-wake speech pipeline, no command-interpreter client, and no native call/message/share execution adapter. Personalized voice and power-button activation remain unavailable in this build. Registration/profile and preference writes, persistent Supabase sessions and account deletion UI are not integrated. Instagram sharing is not implemented. Accessibility and MediaStore behavior still need device testing. Deno static type checks pass for all five Edge Function entry points. The migrations are applied and function deployments are active, but authenticated authorization, RLS isolation, OAuth, account deletion, and provider integration remain open.

At the latest verified point, the dashboard TypeScript check, three dashboard unit tests, and production build passed; its minified JavaScript bundle is 512.60 kB and triggers Vite's advisory 500 kB warning. Preview returned HTTP 200 for the application, `/manus-routes.json` (valid six-route JSON), and the SVG favicon. The offline backend Node suite passes 9/9, and Deno successfully type-checked all five Edge Function entry points. The Android Gradle 8.9 wrapper is present and the pure Kotlin `:core:test` suite passes on JDK 21 with Java 17 bytecode targets, including visible-only Reel-context unit tests. This environment has no Android SDK Platform 35, `adb`, or Android device; Google OAuth client configuration and Groq credentials are unavailable, and the dashboard/Android clients are not yet wired to the project's public values. No Android app build, live authenticated backend integration, or APK is claimed. Public publishing remains off and was not requested.
