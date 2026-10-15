import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { parse } from "yaml";
import { z } from "zod";

/** My and API compile the same version from the canonical document presented for acceptance. */
export const termsVersionPluginFn = (): Plugin => ({
	name: "serakki:terms-version",
	async config() {
		const source = await readFile(new URL("../../../TERMS.md", import.meta.url), "utf8");
		const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
		const { version } = z
			.object({
				version: z.iso.date(),
			})
			.parse(parse(frontmatter?.[1] ?? ""));
		return {
			define: {
				__SERAKKI_TERMS_VERSION__: JSON.stringify(version),
			},
		};
	},
});
