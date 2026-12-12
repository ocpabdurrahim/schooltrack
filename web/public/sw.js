/**
 * This service worker exists so the site can be INSTALLED. That is its whole
 * job, and it deliberately does nothing else.
 *
 * Chrome will only turn a website into a real app on an Android home screen --
 * its own icon, its own window, no address bar -- if the site registers a
 * worker with a fetch handler. So there is one, and it hands every request
 * straight back to the browser by not answering it.
 *
 * IT MUST NOT CACHE. The app finds out it is out of date by fetching
 * index.html and comparing the build stamp inside it against the one compiled
 * into the bundle (see data/freshness.ts, which exists because an afternoon
 * was lost to a tab that would not update). A worker that served index.html
 * from a cache would make the running page permanently blind to new deploys --
 * the same bug, welded shut, on every phone, with no way to tell from the
 * screen. Data offline is already handled, by Firestore's own cache.
 *
 * The cost is that the app will not open with no connection at all. That is a
 * fair trade for now and a deliberate one; making it open offline means
 * caching the shell, and that has to be done carefully rather than as a side
 * effect of wanting an icon.
 *
 * To switch it off: delete this file, deploy, and the browser drops the
 * registration. Hosting serves it no-cache (firebase.json), so that takes
 * effect on the next visit rather than being stuck for a year.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
