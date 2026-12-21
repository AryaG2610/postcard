# Postcard

Postcard is a React app built with Vite. It can run as a website or be packaged for iOS with Capacitor.

## Web development

```sh
npm ci
npm run dev
```

Create a production web build with `npm run build`.

## Supabase cloud sync

The app remains local-first: edits are saved to this device immediately. Cloud sync is enabled only when the app is configured with a Supabase project and the user signs into the same account on web and iOS. The Supabase publishable/anon key is intended for clients; never put a `service_role` key in `.env`, app code, or the iOS bundle.

1. Create a Supabase project and enable email/password authentication. In Authentication → Sign In / Providers → Email, turn **Confirm email** off to let users sign up and sign in immediately without an email-link verification step. This is a Supabase project setting; the app cannot disable it. Existing accounts that are still unconfirmed may need to be confirmed in Supabase before password sign-in will work. With email/password auth, no OAuth callback or custom iOS URL scheme is required.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). Row-level security restricts each account to its own notebook, and the script adds the notebook table to Supabase Realtime for cross-device updates.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the project’s API settings. The legacy `VITE_SUPABASE_ANON_KEY` variable is also accepted. These client-side keys are designed to be public; never use a `service_role` or secret key. Keep `.env.local` on your own machine and do not send keys in chat. Restart Vite after changing these values.
4. Build/sync iOS again with `npm run ios:sync`; the same project URL and publishable/anon key must be available to the Vite build before syncing.
5. Create or sign into the same email/password account on both clients. The notebook loads after sign-in; edits upload automatically, remote changes stream through Realtime, and online/reopen refresh provides a fallback.

A fresh installation starts with an empty notebook; starter research remains available when searching for and adding destinations. Each signed-in account has a separate local cache and cloud notebook. An existing cloud notebook is loaded when that account has no local cache on the device; a brand-new account starts empty instead of inheriting another account’s or the device-only notebook. The device-only notebook remains available after signing out. If both the device and cloud copy for an account already contain data, the app pauses and asks whether to merge distinct destinations, keep this device, or use the cloud copy. Review the choice carefully: matching destination IDs keep this device’s version when merging. Before replacing either copy, the app saves it as a local conflict backup on the device resolving the conflict; backups remain in local storage and are not exposed through the notebook UI. Concurrent updates use an optimistic revision check; the app never silently overwrites a newer cloud copy. Offline changes remain in local storage and automatically sync after reconnecting. Photos are no longer part of the app.

### Removing legacy photo data

The app's one-time local cleanup removes legacy photo metadata from local notebooks, sync bases, and conflict backups for all accounts on that device, then deletes the local `postcard-photo-cache` IndexedDB database. To remove existing cloud photo metadata for all accounts, first back up the data, then review and run [`supabase/remove-photo-feature.sql`](supabase/remove-photo-feature.sql) in the intended Supabase project's SQL Editor. This migration removes only each destination's `photos` field and the old bucket access policies; it preserves other notebook fields. Finally, use Supabase Dashboard → Storage to empty and delete the private `postcard-photos` bucket. The migration is intentionally separate and is not run by the app.

If Supabase is not configured, the app displays the setup steps instead of opening the notebook. A compact sync indicator and sign-out button appear in the notebook header after sign-in. No credentials or account data are included in the repository.

## iOS development

You need macOS, Xcode, and CocoaPods installed. Install dependencies, then add the iOS project once:

```sh
npm ci
npm run ios:add
```

After changing the React app, build and copy it into the native project with:

```sh
npm run ios:sync
npm run ios:open
```

In Xcode, choose an iOS simulator or connected device and run the `App` target. You can also use `npm run ios:run` to sync and launch on an available simulator. For a physical device or App Store distribution, configure signing and provisioning in Xcode; App Store release also requires the appropriate Apple Developer account, app assets, and store metadata.
