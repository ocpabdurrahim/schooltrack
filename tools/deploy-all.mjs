#!/usr/bin/env node
/**
 * Deploy the web app + Firestore rules to EVERY school in schools.json.
 *
 *   node tools/deploy-all.mjs              all schools
 *   node tools/deploy-all.mjs --only uskill
 *   node tools/deploy-all.mjs --dry-run    build + verify, deploy nothing
 *   node tools/deploy-all.mjs --skip-rules hosting only
 *
 * Each school is its own Firebase project. For each one this builds the web
 * app with that school's config injected via VITE_* env vars (see
 * web/src/firebase.ts — no source files are edited), verifies the built
 * bundle really names that school's project and id, and only then deploys
 * hosting + rules to that project. The verification is the guard against
 * the wrong-school deploy: a mismatch aborts before anything is uploaded.
 *
 * Stops at the first failure; schools already done stay done, re-running is
 * safe.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const skipRules = args.includes('--skip-rules');
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;

const { schools } = JSON.parse(readFileSync(join(root, 'schools.json'), 'utf8'));
const targets = schools.filter((s) => !only || s.id === only);
if (targets.length === 0) {
  console.error(`No school matches --only ${only}. Known: ${schools.map((s) => s.id).join(', ')}`);
  process.exit(1);
}

/**
 * The WEB app config for a project, straight from Firebase. schools.json
 * holds the ANDROID app's apiKey/appId (for the APK registry); that key is
 * restricted to the Android app and email/password sign-in with it fails
 * with "email and password did not match". Never build the web app with it.
 */
function webConfigFor(school) {
  if (school.webApiKey && school.webAppId) {
    return { apiKey: school.webApiKey, appId: school.webAppId };
  }
  // A project can hold several web apps; sdkconfig then needs an app id.
  // List them and take the first (they share the project's apiKey anyway).
  const list = spawnSync('firebase', ['apps:list', 'WEB', '--project', school.projectId], {
    cwd: root, encoding: 'utf8', shell: process.platform === 'win32',
  });
  const appId = (list.stdout || '').match(/1:\d+:web:[0-9a-f]+/)?.[0];
  const r = spawnSync('firebase', [
    'apps:sdkconfig', 'WEB', ...(appId ? [appId] : []), '--project', school.projectId,
  ], {
    cwd: root, encoding: 'utf8', shell: process.platform === 'win32',
  });
  if (r.status !== 0) {
    console.error(`\nCould not read the web config for ${school.name} (${school.projectId}).`);
    console.error('Is there a Web app registered in that Firebase project, and are you logged in (firebase login)?');
    console.error(r.stderr || r.stdout || '');
    process.exit(1);
  }
  const m = (r.stdout || '').match(/\{[\s\S]*\}/);
  const cfg = m ? JSON.parse(m[0]) : null;
  if (!cfg?.apiKey || !cfg?.appId || cfg.projectId !== school.projectId) {
    console.error(`\nWeb config for ${school.name} looks wrong: ${JSON.stringify(cfg)}`);
    process.exit(1);
  }
  return cfg;
}

function run(cmd, cmdArgs, env) {
  console.log(`\n$ ${cmd} ${cmdArgs.join(' ')}`);
  const r = spawnSync(cmd, cmdArgs, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) {
    console.error(`\nFAILED: ${cmd} ${cmdArgs.join(' ')} (exit ${r.status})`);
    process.exit(r.status ?? 1);
  }
}

/** The bundle must name this school's project and id, or we deploy nothing. */
function verifyBundle(school) {
  const assets = join(root, 'web', 'dist', 'assets');
  const js = readdirSync(assets)
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(assets, f), 'utf8'))
    .join('\n');
  const manifest = readFileSync(join(root, 'web', 'dist', 'manifest.webmanifest'), 'utf8');
  const problems = [];
  if (!js.includes(school.projectId)) problems.push(`bundle does not contain projectId ${school.projectId}`);
  if (!js.includes(school.id)) problems.push(`bundle does not contain school id ${school.id}`);
  for (const other of schools) {
    if (other.id !== school.id && js.includes(other.projectId)) {
      problems.push(`bundle ALSO contains ${other.name}'s projectId ${other.projectId}`);
    }
  }
  if (!manifest.includes(school.name)) problems.push(`manifest does not name ${school.name}`);
  if (problems.length) {
    console.error(`\nREFUSING to deploy ${school.name}:`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`Verified bundle: ${school.name} (${school.projectId})`);
}

for (const school of targets) {
  console.log(`\n=== ${school.name} -> ${school.projectId} ===`);
  const web = webConfigFor(school);
  const env = {
    VITE_SCHOOL_ID: school.id,
    VITE_SCHOOL_NAME: school.name,
    VITE_FIREBASE_API_KEY: web.apiKey,
    VITE_FIREBASE_AUTH_DOMAIN: `${school.projectId}.firebaseapp.com`,
    VITE_FIREBASE_PROJECT_ID: school.projectId,
    VITE_FIREBASE_STORAGE_BUCKET: web.storageBucket || school.storageBucket,
    VITE_FIREBASE_SENDER_ID: web.messagingSenderId || school.senderId,
    VITE_FIREBASE_APP_ID: web.appId,
  };
  run('npm', ['--prefix', 'web', 'run', 'build'], env);
  verifyBundle(school);
  if (dryRun) {
    console.log(`Dry run: would deploy hosting${skipRules ? '' : ' + rules'} to ${school.projectId}`);
    continue;
  }
  // firebase.json names Matkhola's hosting sites; deploying it to another
  // project fails ("could not find site ..."). Other schools get a generated
  // config: same rules/indexes, one hosting site (the project's default
  // site unless schools.json says otherwise).
  const isDefault = school.projectId === 'schooltrack-1941';
  const configPath = join(root, `firebase.deploy-${school.id}.json`);
  if (!isDefault) {
    const base = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
    const main = base.hosting[0];
    writeFileSync(configPath, JSON.stringify({
      firestore: base.firestore,
      hosting: [{ ...main, site: school.hostingSite || school.projectId }],
    }, null, 2));
  }
  try {
    run('firebase', [
      // --config is a global option: it must come before the subcommand.
      ...(isDefault ? [] : ['--config', process.platform === 'win32' ? `"${configPath}"` : configPath]),
      'deploy',
      '--only', skipRules ? 'hosting' : 'hosting,firestore',
      '--project', school.projectId,
    ], {});
  } finally {
    if (!isDefault) rmSync(configPath, { force: true });
  }
}

console.log(`\nDone: ${targets.map((s) => s.name).join(', ')}${dryRun ? ' (dry run, nothing deployed)' : ''}`);
