import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { normalizePath, type Plugin } from "vite";

const bridge = normalizePath(
	fileURLToPath(new URL("../../engine-worker/constant/NodeEngineWasmUrl.ts", import.meta.url)),
);
const image = new URL("../../../.out/engine/wasm/serakki-engine.wasm", import.meta.url);

/** Preserve a real relative file URL for both standalone and packaged Node entrypoints. */
export const nodeEngineAssetsPlugin = (): Plugin => {
	let reference: string | undefined;
	let source: Buffer | undefined;
	return {
		name: "serakki-node-engine-assets",
		enforce: "pre",
		load: async function (id) {
			if (id !== bridge) return;
			source = await readFile(image);
			reference = this.emitFile({
				type: "asset",
				name: "serakki-engine.wasm",
				source,
			});
			return `export const NodeEngineWasmUrl = import.meta.ROLLUP_FILE_URL_${reference};`;
		},
		resolveFileUrl({ referenceId, relativePath }) {
			if (referenceId === reference)
				return `new URL(${JSON.stringify(relativePath)}, import.meta.url).href`;
		},
		async writeBundle(options) {
			if (reference === undefined || source === undefined) return;
			if (options.dir === undefined)
				throw new Error("Node engine assets require an output directory.");
			const emitted = await readFile(resolve(options.dir, this.getFileName(reference)));
			if (!emitted.equals(source))
				throw new Error("Emitted Node engine image differs from its build input.");
		},
	};
};
