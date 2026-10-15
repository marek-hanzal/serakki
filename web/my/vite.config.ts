import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { HostedBrowserViteConfig } from "../../src/application-build/config/HostedBrowserViteConfig.ts";
import { registrationArtworkPlugin } from "./build/plugin/registrationArtworkPlugin.ts";

export default defineConfig({
	...HostedBrowserViteConfig,
	root: fileURLToPath(new URL(".", import.meta.url)),
	plugins: [
		...(HostedBrowserViteConfig.plugins ?? []),
		registrationArtworkPlugin,
	],
	build: {
		...HostedBrowserViteConfig.build,
		rolldownOptions: {
			...HostedBrowserViteConfig.build?.rolldownOptions,
			input: [
				fileURLToPath(new URL("./index.html", import.meta.url)),
				fileURLToPath(new URL("./register/index.html", import.meta.url)),
			],
		},
	},
});
