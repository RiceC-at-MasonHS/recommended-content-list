self.addEventListener('install', (event) => {
    console.log('Service Worker installing...');
    event.waitUntil(
        caches.open('rec-list-cache').then(async (cache) => {
            const urls = [
                './src/index.html',
                './src/share.html',
                './src/styles.css',
                './src/app.js',
                './manifest.json',
                './src/assets/icons/favicon-96x96.png',
                './src/assets/icons/apple-touch-icon.png',
                './src/assets/icons/web-app-manifest-192x192.png',
                './src/assets/icons/web-app-manifest-512x512.png'
            ];
            for (const u of urls) {
                try {
                    const resp = await fetch(u);
                    if (resp.ok) await cache.put(u, resp.clone());
                } catch (err) {
                    console.warn('SW cache add failed for', u, err);
                }
            }
        })
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    const url = new URL(req.url);

    // Intercept the share target POST and redirect to share.html with share data
    // as query params so the teacher can confirm tags before submitting.
    if (req.method === 'POST' && url.pathname.endsWith('/share.html')) {
        event.respondWith((async () => {
            try {
                const formData = await req.formData();
                const params = new URLSearchParams();
                for (const [k, v] of formData.entries()) {
                    params.set(k, v);
                }
                const redirectUrl = new URL(url);
                redirectUrl.search = params.toString();
                return Response.redirect(redirectUrl.toString(), 303);
            } catch (err) {
                return new Response('Error: ' + err.message, { status: 500 });
            }
        })());
        return;
    }

    // Cache-first for all other requests.
    event.respondWith(
        caches.match(event.request).then((response) => {
            return response || fetch(event.request);
        })
    );
});
