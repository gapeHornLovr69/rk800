# RK800 Android client

Native Kotlin + Jetpack Compose application. The Android source is divided into a pure Kotlin `:core` domain module and Android app feature packages; it does not use WebView or Expo.

## Build configuration

Requires JDK 17+ and Android SDK Platform 35. The repository includes the official Gradle 8.9 wrapper for Android Gradle Plugin 8.7.3. Configure only the public Supabase project URL and anon/publishable key at build time:

```sh
cd android
export SUPABASE_URL='https://<project-ref>.supabase.co'
export SUPABASE_ANON_KEY='<public-anon-or-publishable-key>'
./gradlew testDebugUnitTest assembleDebug
```

The values are compiled as Android `BuildConfig` fields; do not put service-role, Groq, or other privileged credentials in this client. OAuth requires Google enabled in Supabase Auth, the app callback `app.rk800://auth/callback` allowlisted in Supabase Auth redirect URLs, and an appropriately configured Google OAuth provider. With missing/blank build-time values, login explicitly reports OAuth unavailable and does not open a browser.

The workspace has JDK 21 and the included Gradle wrapper, but no Android SDK or `adb`. The pure Kotlin `:core:test` suite passes with the Java 17 bytecode target. The Android application compile, device tests, and APK generation have not been run; no APK is claimed. Install Android SDK Platform 35 and the required build tools before running the app build command above.

## Implemented boundaries and limitations

- The app includes login, registration, assistant selection, voice calibration, activation settings, tactical console, command history, and user settings routes. Supabase OAuth uses authorization-code PKCE and an app deep link; the current client keeps the access token in memory and does not yet persist profiles or sessions.
- The profile form accepts DOB and computes age only for date validation; age is not a stored field. Choices are exact. Assistant names allow the three presets or a custom string. Activation choices are exact; personalized voice and power button are shown unavailable until capability/model support is explicitly provided. Notification-shade activation posts a user-visible notification action after notification permission is granted; it opens the app but does not start a background microphone.
- Voice calibration is metadata/UI only; there is no wake-word engine or always-on microphone. No microphone permission or background microphone service is requested.
- Gallery querying uses MediaStore capture timestamps, requests permission only when search is invoked, and reports absent capture timestamps rather than substituting import dates. This client slice does not upload/index gallery data.
- Instagram is an independent opt-in accessibility boundary that requires matching semantic nodes and uses no guessed coordinates. Reels/share controls may not exist in current Instagram builds; absence is reported as unavailable. User-selected contact flow is not represented as an automated contact selection.
- Typed actions pass a model-independent allowlist/safety review. Call/message/share/delete require an explicit operation-specific confirmation; cancel clears pending state before the commit callback. Uncertain requests are not auto-replayed. End-to-end native action adapters are intentionally limited and are not claimed as complete.

## Validation status

Core unit tests cover DOB age and leap-day behavior, exact option sets, UTC December 2023 inclusive boundaries, action validation/safety, confirmation/cancel no-side-effect behavior, and retry rules. Run `:core:test` and Android app tests/compilation on a machine with the required Gradle distribution and Android SDK. Device, OAuth-provider, accessibility, and MediaStore integration smoke tests remain outstanding.
