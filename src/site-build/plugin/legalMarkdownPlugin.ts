import { Effect } from "effect";
import type { Plugin } from "vite";
import { readLegalMarkdownDocumentFx } from "../fx/readLegalMarkdownDocumentFx.ts";

export const legalMarkdownPlugin: Plugin = {
	name: "serakki:legal-markdown",
	enforce: "pre",
	async load(id) {
		if (!id.endsWith(".md?legal")) return null;
		const file = id.slice(0, -"?legal".length);
		this.addWatchFile(file);
		const document = await Effect.runPromise(readLegalMarkdownDocumentFx(file));
		return `export const version = ${JSON.stringify(document.version)}; export default ${JSON.stringify(document)};`;
	},
};
