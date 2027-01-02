import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The build's own name, put in two places that must agree: compiled into the
 * bundle as __BUILD__, and written into index.html as a <meta>. The running
 * app compares the two to know whether it is the one deployed — see
 * src/data/freshness.ts, and the afternoon described at the top of it.
 *
 * The commit, so it can be looked up, and the minute, so two builds of the
 * same commit are still different builds. Falls back to the time alone
 * outside a checkout, where there is no commit to name.
 */
const buildId = (() => {
  const when = new Date().toISOString().slice(0, 16).replace('T', ' ');
  try {
    const sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim();
    return sha ? `${sha} ${when}` : when;
  } catch {
    return when;
  }
})();

/**
 * The installed app's manifest.
 *
 * GENERATED, not a file in public/, because the name on the home screen is the
 * school's and every school builds this repo with its own src/firebase.ts. A
 * checked-in manifest would have said "Matkhola" on uSkill's phones, and the
 * mistake would have been invisible until somebody installed it.
 *
 * The name is read out of firebase.ts as TEXT. Importing it would run the
 * Firebase SDK inside the config, for one string.
 */
const schoolName = (() => {
  if (process.env.VITE_SCHOOL_NAME) return process.env.VITE_SCHOOL_NAME;
  const src = readFileSync(new URL('./src/firebase.ts', import.meta.url), 'utf8');
  const m = src.match(/VITE_SCHOOL_NAME \|\| '([^']+)'/);
  if (!m) throw new Error('vite.config: no SCHOOL_NAME in src/firebase.ts');
  return m[1];
})();

const manifest = JSON.stringify({
  name: schoolName,
  // Android gives the label under the icon about a dozen characters. The first
  // word is what distinguishes these in practice: Matkhola, uSkill.
  short_name: schoolName.split(' ')[0],
  id: '/',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#0a7d55',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    // Separate, and NOT the same file: Android crops a maskable icon to
    // whatever shape the launcher uses, so this one is drawn smaller.
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2);

export default defineConfig({
  plugins: [
    react(),
    {
      // Served in dev too, so the manifest can be checked without a build.
      name: 'web-app-manifest',
      configureServer: (server) => {
        server.middlewares.use('/manifest.webmanifest', (_req, res) => {
          res.setHeader('Content-Type', 'application/manifest+json');
          res.end(manifest);
        });
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest });
      },
    },
    {
      name: 'build-stamp',
      transformIndexHtml: (html: string) => html.replace(
        '</head>',
        `  <meta name="schooltrack-build" content="${buildId}">\n  </head>`,
      ),
    },
  ],
  define: { __BUILD__: JSON.stringify(buildId) },
  server: { port: 5173 },
  build: { outDir: 'dist', sourcemap: true },
});
