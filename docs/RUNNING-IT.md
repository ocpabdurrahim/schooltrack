# Running SchoolTrack — the operator's notes

For whoever keeps the system alive: deploying, releasing, backups, and the
handful of things only a person with the right accounts can do.

Setting the app up for a DIFFERENT school is its own runbook:
[NEW-SCHOOL.md](NEW-SCHOOL.md).

Everything here is about **schooltrack-1941**, the Firebase project behind the
live school. That is the project's id, which Firebase will not let anybody
change; it is not the address people use. The school's address is
**matkholahighschool.web.app** — see "Two addresses, one app" below.

---

## 1. What is where

| Thing | Where |
|---|---|
| Website | <https://matkholahighschool.web.app> — the one to give people |
| Website (old address) | <https://schooltrack-1941.web.app> — still works, same app |
| Android download page | <https://matkholahighschool.web.app/app> |
| Releases (the .apk files) | <https://github.com/ocpabdurrahim/schooltrack/releases> |
| Source | <https://github.com/ocpabdurrahim/schooltrack> — **public** |
| Database, auth, hosting | Firebase project `schooltrack-1941` |
| Signing key | `android/keystore.properties` + the keystore it points at — **not in the repo** |

**The repository is public.** Nothing with a real student's name, a parent's
mobile number, a service-account key or the keystore may ever be committed.
`.gitignore` covers the known shapes, but the rule is: read
`git diff --cached --name-only` before every commit, every time.

---

## 1a. Two addresses, one app

A Firebase project id is permanent, so `schooltrack-1941` could not be renamed
into something a parent would recognise. What CAN be added is a second hosting
**site** inside the same project, with any free name. So there are two:

| Site | Address | Serves |
|---|---|---|
| `matkholahighschool` | <https://matkholahighschool.web.app> | the app |
| `schooltrack-1941` | <https://schooltrack-1941.web.app>, `.firebaseapp.com` | a 301 to the above |

The old site is **parked**: `firebase.json` gives it `web/parked` and two
redirects, so every path answers `301` to the same path on the school's
address. An old bookmark or printed link still lands in the right place
instead of showing a Firebase error. `web/parked/index.html` is only a
fallback for a request the redirects somehow miss — verified unreachable in
normal use, because Firebase answers redirects BEFORE static files.

**The one thing still served from the old name**, and it must stay: Firebase's
`/__/auth/*` pages, which is where the password-reset email sends people.
That namespace is reserved and outranks both redirects and static files, so
parking the site did not touch it. Checked after every change above:

```
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" \
  https://schooltrack-1941.firebaseapp.com/__/auth/handler
# must print "200" with an EMPTY redirect_url -- never a 301
```

**Two console jobs left**, neither of which the CLI can do, both under
Authentication → Settings:

1. Add `matkholahighschool.web.app` to **Authorized domains**. Sign-in is
   email and password, so nothing is broken today; it would start to matter
   the moment a `continueUrl` or an OAuth provider is used.
2. The reset email still points at `schooltrack-1941.firebaseapp.com`. To put
   the school's name in that email too, set the action URL to
   `https://matkholahighschool.web.app/__/auth/action` — but do job 1 FIRST,
   or the links break.

To give the school a proper domain of its own later (`matkholahighschool.com`,
or a `.edu.bd`), buy the name and add it under Hosting → Add custom domain;
Firebase issues the certificate free. Nothing in the app needs changing.

## 2. Deploying the website

```
npm run web:deploy
```

That builds and publishes. It takes about a minute. Afterwards, check that
what is live is what you built — open the site, and if you want certainty,
fetch the JS bundle and look for a string you changed.

Rules and indexes are separate, and are deployed when they change:

```
npm run rules:deploy
```

---

## 3. Releasing the Android app

1. Bump both numbers in `android/app/build.gradle.kts` —
   `versionCode` (an integer that must always increase) and `versionName`.
2. `cd android && ./gradlew assembleRelease`
3. **Check the artefact, not the gradle file:**
   `aapt2 dump badging app/build/outputs/apk/release/app-release.apk | head -1`
   — it must show the version you just set. A stale APK sitting in `outputs/`
   from a failed build looks identical otherwise.
4. Copy it to `SchoolTrack-<version>.apk` — every release so far uses that
   name, and the download page relies on the pattern being recognisable.
5. `gh release create v<version> --title "SchoolTrack <version>" --notes-file - <file>`

The app updates itself from GitHub: it checks a few hours after a release,
downloads, verifies the SHA-256, the package name, the signature and the
version code, and installs in the background. Version comparison is numeric,
so 1.5.10 is correctly newer than 1.5.9.

**Losing the keystore is unrecoverable.** Android will only accept an update
signed with the same key. Without it, every phone must uninstall and reinstall,
and nothing carries over. Back up `android/keystore.properties` and the
keystore file somewhere that is not this machine.

---

## 4. Accounts and access

- A new person creates their own account on the site, confirms the email, and
  then the head teacher grants a role on **Setup → Users**. Nobody can grant
  themselves one.
- **There is currently one ADMIN.** That is a single point of failure: if that
  account is lost, nobody can grant roles. Add a second ADMIN — it needs the
  head teacher's own email address, and takes a minute on Setup → Users.
- The rules are in `firebase/firestore.rules` and are the real protection. The
  screens only hide what the rules would refuse anyway.

---

## 5. Backups

**Set up on 2026-11-28 and proven by restoring.** Firestore's own scheduled
export needs the Blaze plan and a billing account; this school is on the free
plan, so the backup is a script on this machine instead.

```
node tools/backup-firestore.mjs
node tools/backup-firestore.mjs --out "E:\SchoolTrack backups" --keep 60
```

It reads every document in every collection — including subcollections, and
including children of a parent document that no longer exists — and writes one
dated NDJSON file. It **only reads**; it cannot write to Firestore. It keeps
the last 30 files and deletes older ones. If it finds nothing it exits with an
error rather than leaving an empty file that looks like a success.

**Where the files go:** `D:\For Claude Project\SchoolTrack-backups` — a sibling
of the project folder, deliberately **outside the
repository**. The script refuses to write inside the working tree, because this
repo is public and a backup is nothing but real names, parents' mobile numbers
and what each family paid. One `git add -A` would publish the school.

**It runs on its own.** A Windows scheduled task, *SchoolTrack Firestore
backup*, runs it **daily at 21:00**, and catches up if the machine was off.
To see it: `Get-ScheduledTaskInfo -TaskName "SchoolTrack Firestore backup"`
(`LastTaskResult` of 0 means it worked). To stop it:
`Unregister-ScheduledTask -TaskName "SchoolTrack Firestore backup"`.

### Restoring

```
node tools/restore-firestore.mjs <file>                        # into the emulator
node tools/restore-firestore.mjs <file> --target live --i-mean-it
```

Restoring is a **separate script on purpose**, so the thing that runs every
night cannot overwrite the school. It defaults to the local emulator. Going to
live needs both flags *and* a typed `RESTORE`. It puts documents back where
they came from, overwriting what is there; it does **not** delete anything the
backup does not contain, because a restore that also emptied collections would
turn one bad afternoon into a total loss.

**The round trip was tested, not assumed:** the live school's 480 documents
were backed up, restored into the emulator, read back and compared field by
field — 480 of 480, nothing missing, nothing altered, timestamps intact.

**Do that drill again every few months.** A backup nobody has restored is a
guess. Restoring into the emulator is free and touches nothing real.

### The gap that is left

The files are on **this machine only**. A failed disk, a theft or a
ransomware afternoon takes the school's records and every backup of them at
the same time. Fix it by pointing the task at a folder that syncs off the
machine — OneDrive, Google Drive, or an external disk you actually plug in:

```
node tools/backup-firestore.mjs --out "C:\Users\Masum\OneDrive\SchoolTrack-backups"
```

That puts real student data in a personal cloud account, which is a decision
about the school's records rather than a technical detail — make it
deliberately. An external disk kept at the school is just as good and keeps the
data in the building.

## 6. Putting it on your own domain

The site works today on `schooltrack-1941.web.app`. A custom domain is
cosmetic but makes it the school's own.

**What to buy.** A `.com` or `.net` is ~৳1,200–1,500 a year from any registrar
and works immediately. A `.com.bd` is cheaper to renew but slower to obtain and
needs paperwork through BTCL. A `.edu.bd` is restricted to recognised
institutions and needs the school's documents — worth it if the school wants
the official mark, not worth the wait otherwise. Buy from a registrar that
gives you **full DNS control** (Namecheap, Cloudflare, GoDaddy, or a local
reseller that lets you edit records yourself); a host that will not let you add
a TXT record cannot be used here.

**Then, in the Firebase console:**

1. Hosting → **Add custom domain** → type the domain.
2. Firebase gives a **TXT record** to prove you own it. Add it at the
   registrar, wait, press Verify.
3. Firebase then gives **two A records**. Add both, remove any existing A
   record for the same name.
4. The certificate is issued automatically — usually within an hour, sometimes
   up to 24.

The CLI cannot add a custom domain; it is a console job. After it is live,
update the two links in `docs/USER-GUIDE.md` and on the ID cards if they carry
the address.

**The Android app needs no change.** It talks to Firebase directly, not through
the website, so the domain does not affect it.

---

## 7. Testing before you ship

```
npm --prefix web run test        # the web suites
cd android && ./gradlew testDebugUnitTest
```

Both must be green. The data layer is covered by twin suites — the same cases
exist in TypeScript and in Kotlin, so the website and the phone cannot drift
apart on a rule. There are **no tests above the data layer**: screens are
checked by running them.

To try something without touching the real school:

```
npm run emulators                 # Firestore + Auth, locally
node tools/seed-emulator.mjs      # invented students, no real names
npm --prefix web run dev:emulator # the site against the emulator
```

The seeded admin is `admin@test.local` / `test-pass-1`. The seed gives each
class one section and no fee rates; add what a test needs.

---

## 8. Known gaps, honestly

- ~~No automatic backup of the data~~ — **done 2026-11-28**: nightly, and the
  restore has been proven. The files are still only on one machine; see the end
  of section 5.
- **One ADMIN account.** See section 4.
- **83 students have no father, mother, mobile or date of birth.** Certificates
  and ID cards print blanks where those belong.
- **No tests above the data layer** on either client.
- **The Gemini mark-sheet scan has never completed a real read** — it is built
  and wired, but has not once been proven on a photographed sheet.
- **The APK download needs two taps** (the release page, then the file). A
  one-tap link would need each release to also carry a fixed-name asset such as
  `SchoolTrack.apk`.
