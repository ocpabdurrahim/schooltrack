# Setting SchoolTrack up for another school

One Firebase project per school. Each school gets its own database, its own
sign-in accounts, its own free tier and its own address — nothing shared, so
one school cannot see another and one school's traffic cannot slow another's.

About 30 minutes, no cost. Example throughout: **uSkill English Academy**,
school id `uskill`, address `uskillenglishacademy.web.app`.

---

## Read this first: keep ONE copy of the code

It is tempting to copy the whole folder per school. Don't.

Every school runs the same `firestore.rules`. The day you fix a security bug
in a forked copy, the other schools keep the bug, and you will not remember
which is which. Keep one repository, switch it between schools with
`firebase use`, and deploy to each in turn. The only things that differ per
school are the six values in the table below.

## Run everything from inside this folder

`firebase-tools` is a local devDependency of this repository, not a global
install, so `npx firebase ...` only works with the repository as the current
directory:

```
cd "D:\For Claude Project\SchoolTrack"
```

From anywhere else npx reports `could not determine executable to run`. If you
would rather not think about it, `npm i -g firebase-tools` once, and then
`firebase ...` works anywhere — but keep using `npx firebase` inside the
repository, so you get the version this project was tested with.

## If a school lives under a different Google account

The CLI holds several accounts at once. Add one — the browser handles the
sign-in:

```
npx firebase login:add
npx firebase login:list
```

Then name the account on every command; `--account` is a global flag:

```
npx firebase projects:list --account head@uskill.example
npx firebase deploy --only hosting --account head@uskill.example
```

**Prefer `--account` over `login:use`.** `login:use` sets a default for the
project DIRECTORY, and every school shares this one directory, so a default
set while working on one school silently applies to the next. Naming the
account each time cannot drift.

`tools/bootstrap.mjs` is the exception: it does not use the CLI login at all,
only `tools/serviceAccount.json` or gcloud credentials. Download that key from
the owning project's own console.

## The six things that change per school

| What | Where |
|---|---|
| Firebase project id | `.firebaserc` (via `firebase use`), `web/src/firebase.ts`, `tools/bootstrap.mjs` |
| Web config, 6 fields | `web/src/firebase.ts` |
| `SCHOOL_ID` | `web/src/firebase.ts` (the web only; Android reads `schools.json`) |
| `SCHOOL_NAME` | `web/src/firebase.ts` — the name on an installed phone icon |
| Android app + config | registered in the school's project, listed in `schools.json` |
| ~~`google-services.json`~~ | nothing to change — it stays Matkhola's, see step 5 |
| Hosting site name | the project id itself, or `firebase.json` |
| First admin's email + password | Firebase console, then `tools/bootstrap.mjs` |

---

## 1. Create the Firebase project

<https://console.firebase.google.com> → **Add project**.

**Name it so the project id IS the address you want.** The default hosting
site is always `<project-id>.web.app`, so a project called
`uskillenglishacademy` gives you `uskillenglishacademy.web.app` for free, with
nothing further to do.

**Expect the plain name to be taken.** Project ids are globally unique across
all of Google Cloud, by everyone, and are never released — `uskillenglishacademy`
was already gone the first time it was tried. `projects:create` then fails
outright with "there is already a project with ID". Nothing is created, so
just try another id.

Checking whether `<name>.web.app` serves a 404 does NOT tell you the id is
free: a project can own the name while serving nothing. The only real test is
to attempt the create.

**So do not fight for a pretty project id.** The address comes from the
hosting SITE name, which is a separate namespace — this project is
`schooltrack-1941` serving `matkholahighschool.web.app`. Take any unique,
boring id (`uskill-english-academy-bd`), then claim the best site name:

```
npx firebase hosting:sites:create uskillenglishacademy
```

**Only after the new project exists and `npx firebase use` reports it.** This
command acts on whichever project is currently selected, so run it while the
CLI is still aimed at another school and you will add this school's address to
that school's project.

...and give it its own block in `firebase.json` (see `RUNNING-IT.md`,
"Two addresses, one app").

Turn **Google Analytics off**. Nothing uses it.

## 2. Turn on Email/Password sign-in

Authentication → **Get started** → Email/Password → **Enable**. Leave
"Email link (passwordless)" off.

**This must stay enabled permanently.** It is not only how people sign in —
it is also the call your own admin screen uses to create staff accounts. Turn
it off and "Add a staff member" stops working.

## 3. Point this repository at the new project

```
npx firebase use --add
```

Pick the new project, give it a short alias (`uskill`). Switch between schools
later with `npx firebase use uskill` or `npx firebase use default`.

Check before every deploy that you are aimed at the right school:

```
npx firebase use
```

## 4. Get the web config

```
npx firebase apps:create WEB "SchoolTrack Web" --project <projectId> --account <...>
npx firebase apps:sdkconfig WEB --project <projectId> --account <...>
```

Name the project and the account even though `firebase use` is already set.
Without them these act on whatever the CLI last pointed at, and the failure is
silent in the worst way: a web app appears, a config prints, and it belongs to
another school's project.

Copy the six values into `web/src/firebase.ts`, replacing the existing
`firebaseConfig`, and set the school id on the line below it:

```ts
export const SCHOOL_ID = 'uskill';
export const SCHOOL_NAME = 'uSkill English Academy';
```

`SCHOOL_NAME` is the label under the icon when somebody installs the site on a
phone, and the manifest is built from it (`vite.config.ts`). It has to be here
rather than read from `settings/school` like the name inside the app, because
a browser reads the manifest at install time, before anyone has signed in —
and the rules keep `settings/school` closed to a signed-out reader. Get it
wrong and uSkill's phones say "Matkhola", which nobody notices until they
install it.

That config is not a secret — it identifies the project and grants nothing.
The rules are what protect the data.

## 5. The phone app

Nothing here. The APK is not built per school and there is no file to swap:
see "The Android app" at the end, which is two commands and a line in
`schools.json`.

**What this step used to say, in case you remember it:** replace
`android/app/google-services.json`, set `SCHOOL_ID` in `Access.kt`, build that
school its own APK, and accept that a phone could hold only one school at a
time. That constant no longer exists. A phone now asks which school on first
run and can switch between them afterwards without signing out, so one APK
serves every school and a new school needs no release at all.

`android/app/google-services.json` is still Matkhola's and still belongs in
the repository: it is what the DEFAULT Firebase app is built from. Do not
replace it for a new school — the new school is reached through
`schools.json`, which creates a second Firebase app beside the default one.
Overwriting it would move every existing phone's stored sign-in to the new
school's project and sign everybody out.

## 6. Create the database and deploy the rules

```
npm run rules:deploy
```

This one command creates the Firestore database as well — the location comes
from `firebase.json` (`asia-south1`). There is no console step.

Do this **before** anything touches the database. A project with no rules
deployed is wide open.

**If the school is under a different Google account, this script cannot be
used.** `rules:deploy` and `web:deploy` are fixed strings in `package.json`
with nowhere to put `--project` or `--account`, so they act on whatever the
CLI currently points at — which, for a school you do not own, is the wrong
project under the wrong identity. Run the command yourself instead, naming
both:

```
npx firebase deploy --only firestore --project <projectId> --account <...>
```

## 7. Deploy the website

```
npm run web:deploy
```

Or, for a school under another account — build first, because the raw deploy
does not:

```
npm run web:build
npx firebase deploy --only hosting --project <projectId> --account <...>
```

**`firebase.json` needs editing too, and this is easy to miss.** The committed
one has TWO hosting entries, each with a `site` key, because Matkhola serves
two addresses. A new project has one site and no name to match those keys, so
the deploy either fails or goes somewhere unintended. Replace the whole
`hosting` value with a single entry and NO `site` key, keeping the `headers`
block — those headers are what let the app notice its own updates.

Visit `https://uskillenglishacademy.web.app` — you should get the sign-in
page.

**Then put the repository back before you do anything else**, and rebuild:

```
git checkout -- firebase.json web/src/firebase.ts
npm run web:build
```

The rebuild matters as much as the revert. Reverting the source leaves
`web/dist` holding the OTHER school's bundle, and the next Matkhola deploy
would quietly publish the new school's configuration to Matkhola's address.
`git status` clean, and a fresh build, is what makes that impossible.

## 8. Create the first admin's sign-in account — do not skip this

Console → Authentication → **Users** → **Add user**. Enter the head teacher's
email and the password you will hand over.

**Why this is mandatory.** Since 11 December 2026 the app has no sign-up
form, and `tools/bootstrap.mjs` only grants access — it cannot create a
Firebase Auth account. So for a brand-new school there is nobody who can
create the first account from inside the app, and nobody who can sign up from
outside it. Without this console step the school is locked out of itself.

Everybody after the first admin is made inside the app, on "Who can sign in".

## 9. Grant that address ADMIN

`bootstrap.mjs` writes the school document, its settings, and the first member
record. It needs admin credentials for the NEW project:

Project settings → **Service accounts** → **Generate new private key** → save
as `tools/serviceAccount.json` (gitignored — this repository is public; never
commit it, and delete it when you are done).

Edit `PROJECT_ID` near the top of `tools/bootstrap.mjs` to the new project id,
then dry-run it:

```
node tools/bootstrap.mjs --school uskill --admin head@uskill.example --name "uSkill English Academy"
```

Read what it says it will write, then commit it:

```
node tools/bootstrap.mjs --school uskill --admin head@uskill.example --name "uSkill English Academy" --commit
```

Ignore its `--verify` flag. Members no longer need a confirmed email address.

## 10. Hand it over

The head teacher signs in at the new address with the password from step 8,
then on "Who can sign in" creates the rest of the staff and gives each their
password. They can change their own from "Forgot your password?".

---

## Check it worked

```
npx firebase use                     # the right school?
curl -s -o /dev/null -w "%{http_code}\n" https://uskillenglishacademy.web.app/
```

Then, signed in as the new admin:

- the school's name shows in the app, not "My School"
- "Who can sign in" lists exactly one person — the admin
- creating a second staff account succeeds
- signing out and in as that second account works

And confirm the schools really are separate: sign in as the Matkhola admin
and check you see nothing of uSkill's. They are different projects, so this
should be impossible by construction — but look once.

## What is still manual, and the risk

Steps 4, 5 and 9 edit source files, so the repository is only ever configured
for ONE school at a time. Before deploying to a school, you must set its
config; deploy the wrong config and you point one school's website at
another school's database.

Guard against it by always running the two checks in "Check it worked"
immediately after `firebase use`, and by never leaving the repository
configured for a school you are not currently working on — switch it back to
`default` (Matkhola) when you finish.

A `tools/new-school.mjs` that writes all of these values from one answer file
would remove that whole class of mistake. It does not exist yet.

## The Android app

The app is **not** rebuilt per school. One APK serves every school: it asks
which one on first run and talks to that school's project from then on
(`android/.../data/Schools.kt`).

What a new school needs is an Android app inside its own Firebase project,
and a line in `schools.json`:

```bash
npx firebase apps:create ANDROID "SchoolTrack" \
  --package-name io.github.ocpabdurrahim.schooltrack \
  --project <projectId> --account <the school's google account>
npx firebase apps:sdkconfig ANDROID <appId> --project <projectId> --account <...>
```

Take `mobilesdk_app_id`, the `current_key`, `project_number` and
`storage_bucket` out of that config and add an entry to `schools.json`:

```json
{ "id": "uskill", "name": "uSkill English Academy",
  "projectId": "uskillenglishacademy", "apiKey": "...",
  "appId": "1:...:android:...", "senderId": "...",
  "storageBucket": "uskillenglishacademy.firebasestorage.app" }
```

Commit it, and PUSH it: phones read `schools.json` from the repository at
startup, so the school appears in the picker **without a new release** — that
is the whole point of the file. Unpushed, it reaches nobody.

The one exception is a phone with no working connection on its very first run.
That falls back to the copy of `schools.json` built into its APK, which knows
only the schools that existed on the day that APK was built, so a brand-new
school will not be there until the next release. The picker says so rather
than showing a short list silently. Online, the entry arrives within seconds
of the push. Nothing is secret in it: a Firebase config names a project
and grants nothing, and `firebase/firestore.rules` is what keeps one school
out of another's records.

The package name is the same for every school on purpose. Separate
applicationIds would mean separate APKs, separate keystores and separate
update channels — the treadmill this replaced.
