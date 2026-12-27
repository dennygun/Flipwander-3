# FlipWander 3

A travel planner that becomes a logbook: the plan in pencil, what really happened in ink next to it. It runs in the browser as a static site, works offline, and syncs through your own Google account.

## What it does

- **Journeys**: all trips, with the current or next one on top.
- **Log**: the page of the day. Tap Arrived and Leaving, and the expected times of the later stops follow. One line takes everything else: `ramen 1200 Raka` becomes an expense paid by Raka, `arrived tsukiji` stamps a stop, `14:30 $12 museum` is converted, and any other text is a note. It also takes speech and photos. Share a page as a picture. Before the trip this screen is a countdown with a readiness check.
- **Book**: the trip as a book. Swipe or use the arrow keys to turn pages.
- **Plan**: drag places into order, move them between days, see travel times and clashes, fix times, shorten the route.
- **Map, Places, Checklist, Budget**: day routes, search, packing suggestions based on the weather, expenses in any currency, settling up.
- **Wallet**: booking codes and ticket files. Codes sync to your account. Files stay on the device.
- **Import and export**: PDF, text, FlipWander files, backups, calendar (.ics), CSV, print.
- **Share**: a link with a copy of the plan. The wallet and the log are never included, expenses only if you choose.

## Your data

Everything is stored in the browser first (`localStorage`, keys starting with `flipwander_v2_`). After signing in it is also stored in Firestore at `users/{uid}`. When two devices changed different things, the changes are combined. The app keeps a copy of your journeys on the device every day (Settings, Earlier copies).

Log entries, times and expenses sync with the journey. Log photos stay on the device that took them, because one Firestore document holds 1 MB for all journeys together. Speech is turned into text by the browser, which may use its maker's servers.

## Publishing

FlipWander 3 has its own address, `https://flipwander3.github.io/`, so it shares no browser storage or offline files with earlier versions. Set up once:

1. Create a free GitHub organization named `flipwander3`.
2. Transfer this repository to it, with the new name `flipwander3.github.io`.
3. Make the repository public and choose Settings, Pages, Source: GitHub Actions. Then run the workflow from the Actions tab. While the repository is private, only the tests run.
4. In the Firebase console, add `flipwander3.github.io` under Authentication, Settings, Authorized domains. Google sign-in is refused until then.

Journeys arrive through Google sign-in, because all versions use the same cloud account, or from a backup file. FlipWander 2.0 and 2.1 therefore still see the same synced journeys, so edit in only one version.

A push to `main` runs the tests and publishes to GitHub Pages (`.github/workflows/pages.yml`). `scripts/stamp.mjs` gives each release a version and tells the service worker which files to store.

The database rules are published separately. After a change to `firestore.rules`, run `firebase deploy --only firestore:rules`, or paste the file in the Firebase console under Firestore, Rules.

For Google sign-in, Google must be enabled under Authentication, Sign-in method.

## Working on it

No build step and no dependencies. Serve the folder and open it:

```
python3 -m http.server 8000
node --test tests/*.test.js
```

| File | Holds |
| --- | --- |
| `js/core.js` | Dates, schedules, routes, budget, merging, import and export. No browser code, covered by tests |
| `js/store.js` | Saving, undo, backups, cloud sync |
| `js/ui.js` | Escaped templates, dialogs, toasts, Back button |
| `js/places.js` | Place search, photos, weather, exchange rates |
| `js/log.js` | The Log: page of the day, writing line, photos, shared picture |
| `js/views.js`, `js/book.js` | Other screens |
| `js/dialogs.js`, `wallet.js`, `share.js`, `import.js`, `offline.js`, `settings.js` | Forms and features |
| `sw.js` | Offline files and updates |

After using a new icon, run `npm i --no-save lucide@0.460.0 && node scripts/icons.mjs`. Third-party files are listed in `vendor/README.md`.
