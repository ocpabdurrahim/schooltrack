// Reads the LIVE Firestore ruleset back, instead of trusting "Deploy complete".
//
//   node read-ruleset.mjs <out-file>
//
// Writes the live rules source to <out-file>; diff or hash that against
// firebase/firestore.rules to see what is ACTUALLY in force. Run it BEFORE a
// rules deploy to see exactly what will change, and AFTER to prove the change
// landed. The scope is firebase.readonly and the key is tools/serviceAccount.json
// (gitignored) -- this needs no new credential, and in particular it is not a
// reason to run `firebase login:ci`, which mints a long-lived CI token.
import { GoogleAuth } from 'google-auth-library';
import { writeFileSync } from 'node:fs';

const PROJECT = 'schooltrack-1941';
const auth = new GoogleAuth({
  keyFile: './serviceAccount.json',
  scopes: ['https://www.googleapis.com/auth/firebase.readonly'],
});
const client = await auth.getClient();

const rel = await client.request({
  url: `https://firebaserules.googleapis.com/v1/projects/${PROJECT}/releases/cloud.firestore`,
});
const name = rel.data.rulesetName;

const rs = await client.request({
  url: `https://firebaserules.googleapis.com/v1/${name}`,
});
const files = rs.data.source.files;
if (files.length !== 1) throw new Error(`expected one file, got ${files.length}`);

writeFileSync(process.argv[2], files[0].content);
console.error(`ruleset ${name.split('/').pop()}  (${files[0].content.length} chars) -> ${process.argv[2]}`);
