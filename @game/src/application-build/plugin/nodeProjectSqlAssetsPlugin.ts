import { fileURLToPath } from "node:url";
import { normalizePath, type Plugin } from "vite";

const bridge = normalizePath(
	fileURLToPath(new URL("../../project-sql/worker/NodeProjectSqlWorkerUrl.ts", import.meta.url)),
);
const entry = normalizePath(
	fileURLToPath(new URL("../../project-sql/worker/projectSql.node.worker.ts", import.meta.url)),
);

/** Native SQLite runs in an emitted ESM worker; its WASM package remains a runtime dependency. */
export const nodeProjectSqlAssetsPlugin = (): Plugin => {
	const references = new Set<string>();
	return {
		name: "serakki-node-project-sql-assets",
		enforce: "pre",
		load(id) {
			if (id !== bridge) return;
			const reference = this.emitFile({
				type: "chunk",
				id: entry,
				fileName: "projectSql.worker.mjs",
			});
			references.add(reference);
			return `export const NodeProjectSqlWorkerUrl = new URL(import.meta.ROLLUP_FILE_URL_${reference});`;
		},
		resolveFileUrl({ referenceId, relativePath }) {
			if (references.has(referenceId))
				return `new URL(${JSON.stringify(relativePath)},import.meta.url).href`;
		},
	};
};
