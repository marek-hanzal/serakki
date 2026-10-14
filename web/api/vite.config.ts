import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
	ssr: {
		noExternal: true,
	},
	build: {
		target: "node24",
		ssr: fileURLToPath(new URL("./src/main.ts", import.meta.url)),
		rolldownOptions: {
			output: {
				entryFileNames: "index.mjs",
			},
		},
	},
});
