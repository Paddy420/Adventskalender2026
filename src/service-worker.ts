/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { self } from '$app/service-worker';
import { immutable, assets } from '$app/manifest';
import { version } from '$app/env';

// App-Shell offline verfügbar machen. Daten kommen aus localStorage (siehe ListStore).
const CACHE = `hp-${version}`;
const PRECACHE = [...immutable.map((f) => f.path), ...assets.map((f) => f.path)];

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((c) => c.addAll(PRECACHE))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => self.clients.claim())
	);
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
	if (url.pathname === '/login' || url.pathname === '/setup') return;

	const precached = PRECACHE.includes(url.pathname);
	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			if (precached) {
				const hit = await cache.match(url.pathname);
				if (hit) return hit;
			}
			// Netzwerk zuerst, bei Funkloch (z. B. im Supermarkt) aus dem Cache.
			try {
				const res = await fetch(req);
				if (res.ok && res.type === 'basic' && !res.redirected) cache.put(req, res.clone());
				return res;
			} catch (err) {
				const hit = (await cache.match(req)) ?? (req.mode === 'navigate' ? await cache.match('/') : undefined);
				if (hit) return hit;
				throw err;
			}
		})()
	);
});
