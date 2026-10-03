// Single-page app: everything renders in the browser (WebHID needs it anyway).
export const ssr = false;
// Still emit an HTML shell per route so GitHub Pages serves them with a 200, not via 404.html.
export const prerender = true;
