import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import type { Plugin } from "vite";
import { compileWikiDocumentFx } from "../../wiki/fx/compileWikiDocumentFx.ts";

const wikiRoot = fileURLToPath(new URL("../../../wiki/", import.meta.url));

/** Both imports compile the same canonical source; article HTML stays outside the global index. */
export const wikiPlugin: Plugin = {
	name: "serakki:wiki",
	enforce: "pre",
	async load(id) {
		const [file, query] = id.split("?");
		if (query !== "wiki-index" && query !== "wiki-html") return null;
		const source = relative(wikiRoot, resolve(file)).split(sep).join("/");
		if (source.startsWith("../") || source.startsWith("_internal/") || !source.endsWith(".md"))
			throw new Error(`Invalid wiki source: ${source}`);
		this.addWatchFile(file);
		const compiled = await Effect.runPromise(compileWikiDocumentFx(file, source.slice(0, -3)));
		return `export default ${JSON.stringify(query === "wiki-index" ? compiled.document : compiled.html)};`;
	},
};
