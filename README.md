# SpotiStats

A Spotify analytics product with a Next.js web dashboard and an Expo React Native app, managed as a pnpm monorepo.

## Workspace

```text
apps/
├── web/       Next.js, Convex, Better Auth, and Spotify API integration
└── mobile/    Expo SDK 58 and Expo Router
```

## Requirements

- Node.js 22.13 or newer
- pnpm 12.26.0 or newer
- A Spotify developer application

## Install

```bash
pnpm install
```

Copy `apps/web/example.env` to `apps/web/.env.local`, then configure Spotify, Convex, and Better Auth as described in [SETUP.md](./SETUP.md).

## Development

```bash
pnpm dev           # web app
pnpm dev:mobile    # Expo development server
```

From the Expo terminal, press `i` for iOS, `a` for Android, or `w` for web.

The mobile app talks directly to the public Convex HTTP endpoint for authentication and reuses the web app's public Convex URLs during local development. For a deployed build, copy `apps/mobile/.env.example` to `apps/mobile/.env.local` and provide the deployment URLs.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm build:ci
```

## Mobile release builds

The Mobile release workflow builds Android and iOS in parallel. Mobile changes on
`main` populate the Gradle and iOS compiler caches that subsequent release tags
can restore. Pull requests touching the mobile app, shared dependency files, or
the mobile workflows run native test builds with those caches read-only. Both
the Android APK and unsigned iOS IPA are uploaded and linked in a PR comment,
which is updated after successful builds of new commits. Downloads require
GitHub sign-in and expire after seven days; the iOS IPA requires signing before
installation on a device. Fork PR comments use a separate trusted workflow that
becomes active once it exists on the default branch. Only `v*` tags and manual
release dispatches publish releases.
The first build after merging these workflow changes will populate cold caches.

Android APKs target `arm64-v8a` by default, supporting modern 64-bit ARM phones.
They do not support 32-bit ARM devices or x86 emulators. To package additional
architectures locally, override the default:

```bash
ANDROID_ARCHITECTURES=arm64-v8a,armeabi-v7a,x86,x86_64 pnpm package:android
```

Android builds enable Gradle task-output caching and parallel execution. iOS
builds enable React Native's ccache support before CocoaPods installation, cache
compiler outputs by runner architecture and Xcode version, and report cache hit
statistics in the workflow logs. Native projects are still generated from the
current app configuration rather than restored from a cache.

## Dependency compatibility

Use `pnpm --filter @spotistats/mobile exec expo install --check` and `pnpm peers check` when updating dependencies.

- Expo SDK 58.1.1 uses React and React DOM 19.3.0 on mobile, React Native 0.88.1, Gesture Handler 3.3.0, Reanimated 4.7.1, and Worklets 0.13.0. These follow the SDK compatibility matrix. The web app uses React and React DOM 19.3.1.
- `@convex-dev/better-auth` 0.13.1 requires Better Auth >=1.7.25 and <1.8. Both apps use 1.7.29 for `better-auth`, `@better-auth/core`, and `@better-auth/expo`.
- ESLint 9.39.5 is the latest compatible release for both apps. The Expo config pulls in `eslint-plugin-import` and `eslint-plugin-react`, and the Next.js config pulls in `eslint-plugin-import` and `eslint-plugin-jsx-a11y`. Their peer ranges exclude ESLint 10.
- TypeScript 6.0.3 satisfies the Expo SDK and the `<6.1` peer range of `eslint-config-next` and `typescript-eslint`. The latter also rejects TypeScript 7 during lint startup.
- The root pins pnpm 12.26.0 from the registry's `latest` channel. The registry publishes 12.27.0 on `next-12`.
- The Xcode tooling's `uuid` override stays on 11.1.1 to preserve CommonJS support. After updating transitive dependencies within their supported ranges, the audit still reports `minimatch` 10.2.6 (Expo Fingerprint requires `^10.2.6` and the fixes are in 11.x) and `ws` 8.21.0 (Convex 1.51.1 pins it exactly).

## Features

- Top tracks and artists across Spotify time ranges
- Listening history and genre analysis
- Historical snapshots and rank changes
- Taste profiles and shareable recap cards
- A native mobile listening dashboard

## License

MIT
