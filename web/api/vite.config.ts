import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig } from "vite";
import { termsVersionPluginFn } from "../../src/application-build/plugin/termsVersionPluginFn.ts";

const publication = process.env.SERAKKI_WEB_PUBLICATION
	? readFileSync(process.env.SERAKKI_WEB_PUBLICATION, "utf8")
	: JSON.stringify({
			games: [],
			projects: [],
		});

export default defineConfig({
	plugins: [
		termsVersionPluginFn(),
	],
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("../../src", import.meta.url)),
		},
	},
	define: {
		__SERAKKI_PUBLICATION_JSON__: JSON.stringify(publication),
		__SERAKKI_PUBLICATION_HASH__: JSON.stringify(
			createHash("sha256").update(publication).digest("hex"),
		),
	},
	ssr: {
		noExternal: true,
	},
	build: {
		target: "node24",
		ssr: fileURLToPath(new URL("./src/main.ts", import.meta.url)),
		rolldownOptions: {
			output: {
				entryFileNames: "index.mjs",
				codeSplitting: false,
			},
		},
	},
});
