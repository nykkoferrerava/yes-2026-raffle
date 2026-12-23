// Keeps a copy of the site on the device, so it opens with no internet.
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
