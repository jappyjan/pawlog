# 🐾 Pawlog

A shared dog tracker that installs as a PWA: walks, pee/poop, meals, weight, health checks, medication, vet visits, reminders with push notifications, and a folder for papers. Two or more people share one household and see each other's changes live.

**Stack:** React 19 + Vite + TypeScript + Tailwind v4 · Convex (database, file storage, scheduler, auth) · Convex Auth (username + password) · Web Push (VAPID) · Workbox service worker.

Everything runs on free tiers: the Convex free plan, plus any static host (Vercel Hobby, Cloudflare Pages, or your own Coolify).

## Features

- **Today**: "time since last pee/poop/walk/meal", walk goal progress, food, reminders due today, and today's log with who logged each entry. One button adds anything: pee, poop, walk, meal, treat, medication, weight, health check, symptom, vet visit, note, a new food, a rating of a behaviour you watch, or a try of each command. Saving an entry offers undo. When Pawlog asks how the behaviours were, the question stands at the top until it is answered, at the latest until the end of the next day.
- **Live walks**: tap *Start walk* and your partner sees "Walking · 12 min" on their phone. When you tap *Walk done*, you tick pee/poop and the duration is filled in for you.
- **Food & calories** (optional): keep a shared food list (kibble, wet food, toppers, treats) with kcal per 100 g or per piece/cup/can and a usual portion. A meal can have several foods, and calories fill in from the amount. Save your regular meals (e.g. *Breakfast* = 120 g kibble + topper) on the **Food & meals** page; the *Meal* button then logs one with a single tap (or repeats the last meal if none are saved). Treats are logged separately, and appetite can be recorded (ate all / most / a little / refused). There's a daily calorie goal with a progress bar. Each food can be tagged with its ingredients, and a day can be marked *fully logged* once everything eaten is in.
- **Stool tracking** (optional): a 1–7 fecal score (2 is ideal), color, and signs such as mucus, blood, worms or straining, on poops and on walks. Warning signs get a *Check* badge. Health shows the share of loose days and names the warning sign.
- **Health checks** (optional): what can be checked at home without a device: breaths and heartbeats a minute at rest (type them, or tap along and Pawlog works out the rate), gum colour, how fast the colour returns, skin fold, energy, drinking and figure (body condition, 1–9). Each says how to check it, and only what was looked at is saved. Breathing is held against 30 a minute and the weeks before, the pulse against the usual one for weight and age. What stands out says what to do; what can't wait, such as pale gums, goes to the top of Health.
- **History**: everything, behaviour ratings and training included, grouped by day, with filters, or as a calendar with one square per day. Tap an entry to edit or delete it, or add a past one. Tries of one command less than an hour apart share a row.
- **Health**: one short page of questions, each answered in a sentence: is the behaviour improving, is there something the dog can't take, is the stool fine, is the weight going where you want, are breathing, pulse and gums fine, is the dog listening better. What needs attention comes first. Each card opens one page per topic with what the answer rests on, a 12-week or 6-month chart with the changes marked in it, whether a change helped, what goes with it, and a way to log right there. Medications with dose schedules and a *Give* button and vet visits have pages of their own.
- **Goals**: weight direction and range, calories a day and a treat limit. Days in the long-term views follow the household's timezone, which Settings can change.
- **Food trials**: allow only certain ingredients or avoid some, with a warning (never a block) before something that breaks the trial is logged, slips, reintroductions and a comparison with the time before.
- **Looking back**: a timeline of everything on one time axis, before-and-after comparisons around a change (food switch, medication, vet visit, trial), patterns across ingredients, foods, medications and walks, and a one-page summary for the vet that prints or copies as text. All of it says how many days it counted and calls missing data unknown; none of it is a diagnosis.
- **Behaviours**: keep an eye on things like paw licking, scratching or head shaking (your own, or quick-add suggestions). You don't have to remember to rate them: in the evening of every 2nd day Pawlog asks about up to three, longest unrated first, with a push notification and a question on Today. One tap answers it (none / mild / moderate / severe, or "don't know"), the first answer counts for the household, and yesterday's question can still be answered today. You can also note something in between from Today, or add a past entry with a note. Health says whether each gets better or worse. The page with all of them shows the 14-day average and a day-by-day strip, and is where archived ones can be restored or deleted.
- **Reminders**: one-off or repeating (daily, weekly, monthly, yearly, every N days). Repeats are timezone- and DST-aware. Quick templates cover flea/tick, deworming, vaccines, nails, grooming and so on. Push notifications go to every household member, there's snooze, and a repeating reminder nags again on its next occurrence if nobody ticks it off. How often and when Pawlog asks about a dog's behaviours (every day, every 2nd or 3rd day, or never) is set here for the household; each person can turn off these notifications for themselves in Settings.
- **Medications**: each scheduled medication creates reminders. Ticking a med reminder, or tapping *Give*, logs the dose and moves the reminder to the next one.
- **Papers**: documents by category (vaccination pass, pedigree, insurance, receipts) with expiry warnings. A document can hold many files (e.g. all insurance PDFs), and they open in a full-screen in-app viewer: PDFs (pdf.js, also offline), photos with zoom, text, video/audio and Word (.docx), with swipe between files, share and download. Microchip, registration and insurance numbers can be copied with one tap.
- **Sharing**: each person has their own account. One person creates the household, the other joins with an 8-character invite code. There's an optional "notify me when my partner walks/feeds/medicates" so nobody feeds the dog twice.
- **Multiple dogs** per household, a photo for each, and a full profile (breed, birthday, chip, vet, insurance, food, clothing measurements in cm, notes).
- **English & German**: follows the browser language automatically, switchable in Settings. Push notifications are sent in each person's language.
- **PWA**: installable, works offline as an app shell, has app shortcuts ("Log a walk"), dark mode, and safe-area insets for iPhone.

## Local development

```bash
npm install
npx convex dev          # first run: log in (or choose a local deployment); writes .env.local
npm run dev             # in a second terminal → http://localhost:5173
```

Push notifications need VAPID keys on the Convex deployment:

```bash
npx web-push generate-vapid-keys
npx convex env set VAPID_PUBLIC_KEY  <public key>
npx convex env set VAPID_PRIVATE_KEY <private key>
npx convex env set VAPID_SUBJECT     mailto:you@example.com
```

`npm test` runs the unit tests of the long-term calculations (Vitest); `npm run typecheck` and `npm run lint` check the code.

To try the long-term views with made-up data, `node scripts/seed-synthetic.mjs` adds three fictional dogs (a year of history, a sparse log, a new dog) to a **local** deployment and prints the sign-in. It refuses any other address.

`npm run test:smoke` runs an end-to-end check against the running deployment. It covers two users, invite-code join, walks, meds, reminder roll-over, goals, questions about behaviours, food tags, trials, food changes, the monthly reads behind the long-term views, health checks, dog deletion, and that another household can neither read nor change any of it.

## Deploying

### 1. Backend (Convex cloud, free)

```bash
npx convex deploy                                   # creates/updates your prod deployment
npx convex env set --prod VAPID_PUBLIC_KEY  ...     # same three VAPID vars as above
npx convex env set --prod VAPID_PRIVATE_KEY ...
npx convex env set --prod VAPID_SUBJECT     mailto:you@example.com
```

The prod URL (`https://<name>.convex.cloud`) is printed and shown in the Convex dashboard.

### 2a. Frontend on Vercel (simplest)

1. Push this folder to a Git repo and import it in Vercel.
2. In the Convex dashboard, go to *Settings → Deploy key* and generate a **production deploy key**.
3. In Vercel's environment variables, add `CONVEX_DEPLOY_KEY` = that key.

`vercel.json` already sets the build command to `npx convex deploy --cmd 'npm run build'`. That deploys the backend and builds the frontend with the right `VITE_CONVEX_URL` on every push.

### 2b. Frontend on Coolify (self-hosted)

Create a new resource from this repo with **Build pack: Dockerfile** and add a build variable:

```
VITE_CONVEX_URL=https://<name>.convex.cloud
```

The image is plain nginx with SPA fallback and correct cache headers for the service worker. Coolify handles the domain and HTTPS. Run `npx convex deploy` yourself whenever you change files in `convex/`.

> HTTPS is required for service workers and push. Both Vercel and Coolify (Let's Encrypt) provide it.

## Backups

The Convex free plan has no scheduled backups, so `.github/workflows/backup.yml` makes one every night (02:17 UTC, or by hand via *Actions → Backup → Run workflow*). It runs `npx convex export --include-file-storage` against production, encrypts the ZIP with [age](https://github.com/FiloSottile/age) and uploads it as a workflow artifact, kept for 90 days.

The repo is public and anyone can download its artifacts, which is why the file is encrypted. The workflow only holds the **public** key (`AGE_RECIPIENT`). The private key is kept offline in a password manager; without it the backups cannot be read.

Setup: add a Convex **production deploy key** as the repo secret `CONVEX_DEPLOY_KEY` (Convex dashboard → production deployment → *Settings → Deploy keys*).

Restore:

```bash
gh run download <run-id> -n pawlog-backup-<timestamp>     # or download from the Actions page
age -d -i pawlog-backup-key.txt -o backup.zip pawlog-backup-<timestamp>.zip.age
npx convex export --prod --include-file-storage --path before-restore.zip   # safety copy first
npx convex import --prod --replace-all backup.zip
```

`backup.zip` is a normal Convex export: one `documents.jsonl` per table plus a `_storage` folder with the uploaded files.

## Installing on phones

- **Android / Chrome**: open the site, then use *Install app* (also in Settings) and enable notifications in *Reminders*.
- **iPhone (iOS 16.4+)**: in Safari, tap *Share* then *Add to Home Screen*. Open Pawlog from the home-screen icon and tap *Enable* notifications. iOS only allows web push for home-screen apps.

Each phone has to enable notifications once.

## Project layout

```
convex/            backend: schema, queries/mutations, scheduler, push (Node action)
  schema.ts        users, households, memberships, dogs, events, foods, medications, reminders, documents,
                   behaviours, behaviour questions, day marks, food trials, food changes, pushSubscriptions
  analysis.ts      bounded reads for the long-term views (one UTC month per query)
  limits.ts, ingredients.ts   limits and the ingredient list, shared with the client
  auth.ts          Convex Auth (username/password components)
  reminders.ts     reminder CRUD + scheduled `fire` → push
  schedule.ts      tz/DST-safe next-occurrence math
  questions.ts     asks about behaviours (crons.ts runs it every 15 minutes) and takes "don't know"
  asking.ts        when a question is due, about what, and until when it is open; shared with the client
  push.ts          web-push sender ("use node")
src/
  pages/           Today, History, Health, HealthTopic, Trial, Timeline, Compare, Patterns, VetSummary, Food,
                   Reminders, Docs (Papers), DogProfile, Settings, SignIn, Onboarding
  components/      Sheet (native <dialog>), EventSheet, WalkSheet, MedicationSheet, PushCard, Layout…
    entry/           the dialog that adds anything, and its steps
    log/             rows of the day log, and correcting ratings and tries
    health/          cards, charts and sections of the health pages
  lib/analysis/    pure calculations behind the long-term views (no React, Convex or clock),
                   with their thresholds in thresholds.ts and tests next to them
  sw.ts            service worker: precache, SPA offline, push + notification click
```
