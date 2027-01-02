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
import { readFileSync, readdirSync } from 'node:fs';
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
  const env = {
    VITE_SCHOOL_ID: school.id,
    VITE_SCHOOL_NAME: school.name,
    VITE_FIREBASE_API_KEY: school.apiKey,
    VITE_FIREBASE_AUTH_DOMAIN: `${school.projectId}.firebaseapp.com`,
    VITE_FIREBASE_PROJECT_ID: school.projectId,
    VITE_FIREBASE_STORAGE_BUCKET: school.storageBucket,
    VITE_FIREBASE_SENDER_ID: school.senderId,
    VITE_FIREBASE_APP_ID: school.appId,
  };
  run('npm', ['--prefix', 'web', 'run', 'build'], env);
  verifyBundle(school);
  if (dryRun) {
    console.log(`Dry run: would deploy hosting${skipRules ? '' : ' + rules'} to ${school.projectId}`);
    continue;
  }
  run('firebase', [
    'deploy',
    '--only', skipRules ? 'hosting' : 'hosting,firestore',
    '--project', school.projectId,
  ], {});
}

console.log(`\nDone: ${targets.map((s) => s.name).join(', ')}${dryRun ? ' (dry run, nothing deployed)' : ''}`);
