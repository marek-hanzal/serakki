import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { normalizePath, type Plugin } from "vite";

const workerBridge = normalizePath(
	fileURLToPath(new URL("../../image-processing/worker/NodeImageWorkerUrl.ts", import.meta.url)),
);
const workerEntry = normalizePath(
	fileURLToPath(
		new URL("../../image-processing/worker/imageProcessing.node.worker.ts", import.meta.url),
	),
);
const fontBridge = normalizePath(
	fileURLToPath(new URL("../../authoring-mcp/constant/ArtworkAtlasFontUrl.ts", import.meta.url)),
);
const fontSource = new URL("../../authoring-mcp/assets/NotoSansMono.ttf", import.meta.url);
const fontLicense = new URL("../../authoring-mcp/assets/NotoSansMono.OFL.txt", import.meta.url);

/** Node's emitted worker/font URLs are relative file URLs, independent of entry depth or cwd. */
export const nodeImageAssetsPlugin = (): Plugin => {
	const references = new Set<string>();
	return {
		name: "serakki-node-image-assets",
		enforce: "pre",
		load: async function (id) {
			if (id === workerBridge) {
				const reference = this.emitFile({
					type: "chunk",
					id: workerEntry,
					fileName: "imageProcessing.worker.mjs",
				});
				references.add(reference);
				return `export const NodeImageWorkerUrl = new URL(import.meta.ROLLUP_FILE_URL_${reference});`;
			}
			if (id === fontBridge) {
				this.emitFile({
					type: "asset",
					fileName: "licenses/NotoSansMono.OFL.txt",
					source: await readFile(fontLicense),
				});
				const reference = this.emitFile({
					type: "asset",
					name: "NotoSansMono.ttf",
					source: await readFile(fontSource),
				});
				references.add(reference);
				return `export const ArtworkAtlasFontUrl = new URL(import.meta.ROLLUP_FILE_URL_${reference});`;
			}
		},
		resolveFileUrl({ referenceId, relativePath }) {
			if (references.has(referenceId))
				return `new URL(${JSON.stringify(relativePath)}, import.meta.url).href`;
		},
	};
};
