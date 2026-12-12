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
| `SCHOOL_ID` | `web/src/firebase.ts`, `android/.../data/Access.kt` |
| `SCHOOL_NAME` | `web/src/firebase.ts` — the name on an installed phone icon |
| Android app + config | registered in the school's project, listed in `schools.json` |
| `google-services.json` | `android/app/` |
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
npx firebase apps:create web "SchoolTrack Web"
npx firebase apps:sdkconfig web
```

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

## 5. Get `google-services.json` (only if you want the phone app)

Project settings → **Your apps** → Add app → Android, with package name
`io.github.ocpabdurrahim.schooltrack` → download `google-services.json` and
replace `android/app/google-services.json`.

Then set the school in `android/app/src/main/java/io/github/ocpabdurrahim/schooltrack/data/Access.kt`:

```kotlin
const val SCHOOL_ID = "uskill"
```

**Note the limit:** every school's APK shares one `applicationId`, so a phone
can hold only ONE school's app at a time, and each school needs its own APK
built after this edit. If you ever need two schools on one phone, change
`applicationId` in `android/app/build.gradle.kts` per school too.

## 6. Create the database and deploy the rules

```
npm run rules:deploy
```

This one command creates the Firestore database as well — the location comes
from `firebase.json` (`asia-south1`). There is no console step.

Do this **before** anything touches the database. A project with no rules
deployed is wide open.

## 7. Deploy the website

```
npm run web:deploy
```

Visit `https://uskillenglishacademy.web.app` — you should get the sign-in
page.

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
npx firebase apps:create android io.github.ocpabdurrahim.schooltrack \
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

Commit it. Phones read `schools.json` from the repository at startup, so the
school appears in the picker **without a new release** — that is the whole
point of the file. Nothing is secret in it: a Firebase config names a project
and grants nothing, and `firebase/firestore.rules` is what keeps one school
out of another's records.

The package name is the same for every school on purpose. Separate
applicationIds would mean separate APKs, separate keystores and separate
update channels — the treadmill this replaced.
