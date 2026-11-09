import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { normalizePath, type Plugin } from "vite";

const moduleId = "virtual:serakki-rust-shadow";
const resolvedId = `\0${moduleId}`;
const bindingFile = normalizePath(
	fileURLToPath(
		new URL("../../../.out/engine-rust/wasm-web/serakki_engine_experiment.js", import.meta.url),
	),
);
const wasmFile = normalizePath(
	fileURLToPath(
		new URL(
			"../../../.out/engine-rust/wasm-web/serakki_engine_experiment_bg.wasm",
			import.meta.url,
		),
	),
);

/** Only an explicitly opted-in build reads Rust artifacts; emitted WASM follows its Worker. */
export const rustShadowPlugin = (): Plugin => {
	const enabled = process.env.SERAKKI_RUST_SHADOW === "1";
	const references = new Set<string>();
	let serving = false;
	return {
		name: "serakki:rust-shadow",
		enforce: "pre",
		configResolved(config) {
			serving = config.command === "serve";
		},
		resolveId(id) {
			return id === moduleId ? resolvedId : undefined;
		},
		async load(id) {
			if (id !== resolvedId) return;
			if (!enabled) return "export const loadRustShadowFn = async () => null;";
			for (const file of [
				bindingFile,
				wasmFile,
			]) {
				try {
					if (!(await stat(file)).isFile())
						throw new Error("Expected a regular artifact.");
				} catch (cause) {
					throw new Error(
						`Missing prepared Rust shadow artifact ${file}. Run argc rust-build before enabling SERAKKI_RUST_SHADOW=1.`,
						{
							cause,
						},
					);
				}
				this.addWatchFile(file);
			}
			let wasmUrl: string;
			if (serving) {
				wasmUrl = `new URL(${JSON.stringify(`/@fs/${wasmFile.replace(/^\/+/, "")}`)}, import.meta.url).href`;
			} else {
				const reference = this.emitFile({
					type: "asset",
					name: "serakki_engine_experiment_bg.wasm",
					source: await readFile(wasmFile),
				});
				references.add(reference);
				wasmUrl = `import.meta.ROLLUP_FILE_URL_${reference}`;
			}
			return [
				`import initialize, { WasmEngine } from ${JSON.stringify(bindingFile)};`,
				"export const loadRustShadowFn = async () => {",
				`  await initialize({ module_or_path: ${wasmUrl} });`,
				"  return { createSessionFn: (sessionJson, identitiesJson) => WasmEngine.from_session_json(sessionJson, identitiesJson) };",
				"};",
			].join("\n");
		},
		resolveFileUrl({ referenceId, relativePath }) {
			if (references.has(referenceId))
				return `new URL(${JSON.stringify(relativePath)}, import.meta.url).href`;
		},
	};
};
