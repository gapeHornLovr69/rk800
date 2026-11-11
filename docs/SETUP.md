# RK800 setup and verification

RK800 is organized as one source workspace with three connected components: `dashboard/` is the React/TypeScript administrator client, `android/` is the native Kotlin/Jetpack Compose client, and `supabase/` contains PostgreSQL migrations and Edge Functions. No WebView or client-side service-role access is used. This document describes source setup; it does not claim that a Supabase project is configured, that Android has been compiled, or that an APK exists.

## Dashboard

Use Node.js and the package manager pinned in the root `package.json` (`pnpm@11.25.0`). From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm dev
```

For a local Supabase project, copy the variable names from `.env.example` into `dashboard/.env.local` and supply only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. These values are public client configuration protected by Supabase Auth and Row Level Security. Never place the service-role key, Groq key, or encryption key in a Vite variable or browser build. Without these values the dashboard remains in an explicit backend-unconfigured state and displays no fabricated telemetry.

Configure Google OAuth in the selected Supabase project before enabling sign-in. Administrator access is granted to a real, Google-verified user by an owner-controlled backend role assignment; no shared password or client-side role override is supported. Dashboard privileged views call role-checked Edge Functions. The dedicated `admin-users` function uses Supabase Admin API access on the server, returns a bounded allowlist, and paginates results.

## Supabase backend

Read [`supabase/README.md`](../supabase/README.md) for the schema, RLS boundaries, function contracts, local testing and administrator bootstrap. The migration is source only until deliberately applied to a selected project. Prefer an isolated local Supabase stack for database and RLS tests. Do not link or push migrations to a live project without choosing and reviewing that project.

Configure the Edge Function secrets using the selected Supabase secret manager. The names are listed in `supabase/.env.example`. `SUPABASE_SERVICE_ROLE_KEY` and `GROQ_KEY_ENCRYPTION_KEY` are backend-only. Generate the AES-256-GCM encryption key outside the repository (for example, `openssl rand -base64 32`), store it only in Edge Function secrets, and keep a separately secured recovery copy. Set `APP_ALLOWED_ORIGIN` to the exact HTTPS origin serving the dashboard. Never commit secret values or local environment files.

After a verified administrator signs in with Google, grant the `admin` role through an owner-controlled SQL session using that user's Auth UUID; the example is in `supabase/README.md`. The Groq credential is entered from the admin dashboard and tested by a protected Edge Function before the encrypted value is promoted. Invalid candidates do not replace an existing valid key. Do not expose or log key material.

The source includes `admin-users`, `admin-analytics`, `assistant-command`, `groq-key`, and `delete-account`. Function deployment, real Google OAuth, RLS integration, provider connectivity and account deletion still require a selected project and test credentials.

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

The Android app currently has no bundled wake-word detector, no continuous or post-wake speech pipeline, no command-interpreter client, and no native call/message/share execution adapter. Personalized voice and power-button activation remain unavailable in this build. Registration/profile and preference writes, persistent Supabase sessions and account deletion UI are not integrated. Instagram sharing is not implemented. Accessibility and MediaStore behavior still need device testing. Deno static type checks pass for all five Edge Function entry points, but backend migration application, Edge Function execution, and live provider integration remain open.

At the latest verified point, the dashboard TypeScript check, three dashboard unit tests, and production build passed; its minified JavaScript bundle is 512.60 kB and triggers Vite's advisory 500 kB warning. Preview returned HTTP 200 for the application, `/manus-routes.json` (valid six-route JSON), and the SVG favicon. The offline backend Node suite passed eight tests, and Deno successfully type-checked all five Edge Function entry points. The Android Gradle 8.9 wrapper is present and the pure Kotlin `:core:test` suite passes on JDK 21 with Java 17 bytecode targets, including visible-only Reel-context unit tests. The environment has no Android SDK Platform 35, `adb`, Supabase CLI, Supabase project credentials, Google OAuth client configuration, or Groq key. No Android app build, live backend integration, or APK is claimed.
