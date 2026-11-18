import { Effect } from "effect";
import type { Plugin } from "vite";
import { readMarkdownHtmlFx } from "../fx/readMarkdownHtmlFx.ts";

export const markdownHtmlPlugin: Plugin = {
	name: "serakki:markdown-html",
	enforce: "pre",
	async load(id) {
		if (!id.endsWith(".md?html")) return null;
		const file = id.slice(0, -"?html".length);
		this.addWatchFile(file);
		const html = await Effect.runPromise(readMarkdownHtmlFx(file));
		return `export default ${JSON.stringify(html)};`;
	},
};
