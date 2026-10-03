/// <reference types="node" />
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { functionsMixins } from 'vite-plugin-functions-mixins';

export default defineConfig({
	plugins: [
		functionsMixins({ deps: ['m3-svelte'] }),
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: (await import('@sveltejs/adapter-static')).default({
				// GitHub Pages serves 404.html for any path it doesn't have a file for,
				// which lets the client-side router take over (and show its own 404).
				fallback: '404.html'
			}),
			paths: {
				// Project pages live at https://<user>.github.io/<repo>/, so the build needs
				// BASE_PATH=/<repo>. Leave it unset (or "/") for a custom domain or a <user>.github.io repo.
				base: (process.env.BASE_PATH ?? '').replace(/\/+$/, '') as '' | `/${string}`,
				// The 404.html fallback is served from arbitrary depths (e.g. /repo/data/motor),
				// where relative asset URLs would break.
				relative: false
			}
		})
	]
});
