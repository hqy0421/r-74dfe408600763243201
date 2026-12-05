const cacheName = "fairtouch-editor-v2";
const root = new URL(self.registration.scope);
const addresses = [
  "./", "./index.html", "./style.css", "./manifest.webmanifest", "./touch-icon.svg",
  "./fixtures/water-cycle.mjs", "./src/storage/drafts.mjs", "./src/model/document.mjs",
  "./src/output/svg.mjs", "./src/preflight/check.mjs",
  "./src/editor/forms.mjs", "./src/editor/app.mjs", "./src/editor/offline.mjs", "./src/geometry/scene.mjs",
  "./src/model/lesson.mjs", "./src/output/lesson.mjs", "./src/preflight/lesson.mjs",
  "./src/editor/lessons.mjs", "./src/storage/lessons.mjs", "./src/editor/widgets.mjs",
  "./src/editor/press.mjs", "./src/model/press.mjs", "./src/geometry/coupon.mjs", "./src/output/coupon.mjs",
  "./src/editor/measure.mjs", "./src/geometry/measure.mjs", "./src/output/measure.mjs",
  "./src/editor/walkthrough.mjs", "./src/model/walkthrough.mjs", "./src/output/walkthrough.mjs",
  "./src/editor/revisions.mjs", "./src/preflight/revisions.mjs", "./src/output/revisions.mjs",
  "./src/editor/preflight.mjs", "./src/preflight/summary.mjs", "./src/output/checksheet.mjs",
];
const assets = new Set(addresses.map(relative => new URL(relative, root).href));

async function installAll() {
  const store = await caches.open(cacheName);
  await store.addAll([...assets].map(address => new Request(address, { cache: "reload" })));
}

async function discardOld() {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith("fairtouch-editor-") && key !== cacheName)
    .map(key => caches.delete(key)));
  await self.clients.claim();
}

async function navigation(request) {
  const cache = await caches.open(cacheName);
  const document = await cache.match(new URL("./index.html", root));
  return document ?? fetch(request);
}

async function resource(request) {
  const cache = await caches.open(cacheName);
  const offline = await cache.match(request);
  return offline ?? fetch(request);
}

self.addEventListener("install", event => event.waitUntil(installAll()));
self.addEventListener("activate", event => event.waitUntil(discardOld()));
self.addEventListener("fetch", event => {
  const request = event.request;
  const address = new URL(request.url);
  if (request.method !== "GET" || address.origin !== root.origin || !address.href.startsWith(root.href)) return;
  const mainPage = address.pathname === root.pathname ||
    address.pathname === new URL("./index.html", root).pathname;
  if (request.mode === "navigate" && mainPage) event.respondWith(navigation(request));
  else if (assets.has(address.href)) event.respondWith(resource(request));
});
self.addEventListener("message", event => {
  if (event.data?.type === "apply-fairtouch-update") self.skipWaiting();
});
