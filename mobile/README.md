# Flow mobile

The Flow app for iPhone and Android, built with Expo (SDK 58) and Expo Router. It talks to the same Supabase project as the web app; Row Level Security protects the data, and the few things that need the server (deleting an account) go to the web app's `/api/app` endpoints.

## Run it on your phone

1. Install **Expo Go** from the App Store or Google Play.
2. Copy `.env.example` to `.env.local` and fill in the publishable key (the same value as the web app's `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
3. From this folder:

   ```bash
   npm install
   npx expo start
   ```

4. Scan the QR code: with the Camera app on iPhone, or from inside Expo Go on Android. The phone and computer need to be on the same Wi-Fi; if they can't see each other, use `npx expo start --tunnel`.

Push notifications don't work in Expo Go on Android; they need a development build (`npx eas-cli@latest build --profile development`).

## Checks

```bash
npm run typecheck
npm run lint
npx expo-doctor
```

## Layout

- `src/app/` — screens (every file is a route). `_layout.tsx` shows sign-in to signed-out people and the tabs to everyone else.
- `src/lib/` — Supabase client (session encrypted at rest), auth state, theme, and data loading.
- `src/components/` — shared controls.
