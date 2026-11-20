# Calfit

A personal nutrition companion for meals at home, in the kitchen, and on the go.

## Run locally

```bash
bun install
bunx expo start
```

To use meal interpretation, set `GEMINI_API_KEY` in the server environment before starting Expo. The key stays on the server and never goes in the mobile bundle. Without it, the capture screen explains that meal analysis is unavailable. Never deploy the unauthenticated development API route publicly. Add user authentication and server-side rate limits first.

## The app

- **Today** shows daily calories, macros, and a chronological food log.
- **Capture** accepts meal descriptions, photos, and voice recordings. Gemini returns estimates that you review before saving.
- **Journal** browses logged days and repeats meals.
- **Insights** summarizes the last seven days of logs.
- **You** stores personal targets and food preferences on the device.

Meals, targets, and food memory stay in local SQLite. Photos are copied into app storage on iOS and Android. A local-device database is not synced or backed up to an account.

## Native features

The two Expo home-screen widgets require a development or production build. They do not run in Expo Go. Rebuild the native app after changing the widget plugin in `app.json`. Camera, microphone, and widget behavior still need native-device verification. Adaptive reminders are not implemented yet.

## Verification

```bash
bunx expo lint
bunx tsc --noEmit
bun scripts/verify-nutrition.ts
bunx expo export -p web
```

