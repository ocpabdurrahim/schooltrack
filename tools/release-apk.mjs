#!/usr/bin/env node
/**
 * Publishes the built APK as a GitHub release, which is where the phone looks
 * for its own updates.
 *
 *   node tools/release-apk.mjs            what it would do, and nothing else
 *   node tools/release-apk.mjs --publish  actually create the release
 *
 * A dry run by default, because this one is public and cannot be taken back
 * quietly: the moment the release exists, every phone with SchoolTrack on it
 * will fetch that APK and install it.
 *
 * WHAT GOES UP IS THE APK AND NOTHING ELSE. A release asset is not a commit:
 * the repository still has no .apk in it, no keystore, and no
 * google-services.json. What the APK itself contains is the same Firebase
 * configuration the website already serves to anybody who opens it — the
 * records are guarded by the Firestore rules and the members list, not by
 * that file being hard to find.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { readFileSync } from 'node:fs';

const publish = process.argv.includes('--publish');

/** The version the Android build is currently set to. */
const gradle = readFileSync('android/app/build.gradle.kts', 'utf8');
const name = /versionName\s*=\s*\(.*\)\s*\?:\s*"([^"]+)"/.exec(gradle)?.[1];
const code = /versionCode\s*=\s*\(.*\)\s*\?\.toInt\(\)\s*\?:\s*(\d+)/.exec(gradle)?.[1];
if (!name || !code) {
  console.error('Could not read versionName/versionCode from build.gradle.kts');
  process.exit(1);
}

const apk = `SchoolTrack-${name}.apk`;
const tag = `v${name}`;

if (!existsSync(apk)) {
  console.error(`${apk} is not here. Build it first:`);
  console.error('   cd android && ./gradlew assembleRelease');
  console.error(`   cp android/app/build/outputs/apk/release/app-release.apk ${apk}`);
  process.exit(1);
}

const mb = (statSync(apk).size / 1024 / 1024).toFixed(1);

/**
 * The release notes: the commits since the last tag that actually changed the
 * ANDROID app, in the user's words.
 *
 * THE PATH FILTER IS THE POINT. Without it this listed every commit in the
 * repository, and 1.6.0 went out announcing fifteen changes when exactly one
 * of them was in the APK -- the other fourteen were the website, the hosting
 * and the docs, none of which a phone ever sees. A changelog naming things
 * the build does not contain is worse than no changelog: it is what somebody
 * reads when the app behaves unexpectedly, and it sends them looking for a
 * feature that was never there.
 *
 * A commit touching both sides still counts; it changed android/ too.
 */
const ANDROID = 'android/';
let notes = '';
let since = '';
try {
  since = execFileSync('git', ['describe', '--tags', '--abbrev=0'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
  notes = execFileSync('git', ['log', '--format=- %s', `${since}..HEAD`, '--', ANDROID],
    { encoding: 'utf8' });
} catch {
  notes = execFileSync('git', ['log', '-12', '--format=- %s', '--', ANDROID], { encoding: 'utf8' });
}
// Worth saying out loud rather than leaving blank: a release with nothing new
// in it for a phone is usually a sign the version was bumped by mistake.
notes = notes.trim() || (since
  ? `No change to the Android app since ${since}.`
  : 'No change recorded.');

console.log(`SchoolTrack ${name} (versionCode ${code})`);
console.log(`  tag    ${tag}`);
console.log(`  file   ${apk}  (${mb} MB)`);
console.log('  notes');
console.log(notes.split('\n').map((l) => `    ${l}`).join('\n'));

// An APK whose versionCode has not moved will be refused by every phone that
// already has this version, and would look like a release that did nothing.
const installed = execFileSync('git', ['tag', '--list'], { encoding: 'utf8' })
  .split('\n').map((t) => t.trim()).filter(Boolean);
if (installed.includes(tag)) {
  console.error(`\n${tag} already exists. Bump versionName and versionCode first.`);
  process.exit(1);
}

if (!publish) {
  console.log('\nDry run. Add --publish to create the release.');
  console.log('Every phone with SchoolTrack installed will then update itself to it.');
  process.exit(0);
}

/**
 * The tag must name the commit this APK WAS BUILT FROM.
 *
 * Without --target, gh tags whatever the default branch points at ON GITHUB,
 * which is not necessarily what is on this machine. 1.7.0 was published
 * before its own version bump had been pushed, so the tag named a tree still
 * saying 1.6.0: checking it out and building would not have reproduced the
 * release. That is a trap worth an afternoon when a version has to be
 * rebuilt, which is exactly when nobody has an afternoon.
 *
 * Refusing an unpushed HEAD rather than tagging it: GitHub cannot tag a
 * commit it does not have, and a release pointing at nothing is worse than
 * one that did not happen.
 */
const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const onGitHub = execFileSync('git', ['branch', '-r', '--contains', head], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
}).trim();
if (!onGitHub) {
  console.error(`\n${head.slice(0, 8)} is not pushed. Push it first, or the tag`);
  console.error('would name a commit GitHub does not have.');
  process.exit(1);
}

execFileSync('gh', [
  'release', 'create', tag, apk,
  '--repo', 'ocpabdurrahim/schooltrack',
  '--target', head,
  '--title', `SchoolTrack ${name}`,
  '--notes', notes,
], { stdio: 'inherit' });

console.log(`\nPublished. Phones will pick ${name} up within a few hours, or at once`);
console.log('from Setup → This version → Check for an update.');
