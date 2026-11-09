import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { normalizePath, type Plugin } from "vite";

const moduleId = "virtual:serakki-rust-shadow";
const resolvedId = `\0${moduleId}`;
const artifactsFn = (directory: string) => {
	const base = new URL(`../../../.out/engine-rust/${directory}/`, import.meta.url);
	return {
		binding: normalizePath(fileURLToPath(new URL("serakki_engine_experiment.js", base))),
		wasm: normalizePath(fileURLToPath(new URL("serakki_engine_experiment_bg.wasm", base))),
	};
};
const scalar = artifactsFn("wasm-web");
const simd = artifactsFn("wasm-web-simd");
// A complete module containing (func (drop (v128.const i32x4 0 0 0 0))).
const simdProbe = [
	0x00,
	0x61,
	0x73,
	0x6d,
	0x01,
	0x00,
	0x00,
	0x00,
	0x01,
	0x04,
	0x01,
	0x60,
	0x00,
	0x00,
	0x03,
	0x02,
	0x01,
	0x00,
	0x0a,
	0x17,
	0x01,
	0x15,
	0x00,
	0xfd,
	0x0c,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x00,
	0x1a,
	0x0b,
];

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
				scalar.binding,
				scalar.wasm,
				simd.binding,
				simd.wasm,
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
			const wasmUrlFn = async (file: string, name: string) => {
				if (serving) {
					return `new URL(${JSON.stringify(`/@fs/${file.replace(/^\/+/, "")}`)}, import.meta.url).href`;
				}
				const reference = this.emitFile({
					type: "asset",
					name,
					source: await readFile(file),
				});
				references.add(reference);
				return `import.meta.ROLLUP_FILE_URL_${reference}`;
			};
			const scalarUrl = await wasmUrlFn(scalar.wasm, "serakki_engine_experiment_bg.wasm");
			const simdUrl = await wasmUrlFn(simd.wasm, "serakki_engine_experiment_simd_bg.wasm");
			return [
				`import initializeScalar, { WasmEngine as ScalarEngine } from ${JSON.stringify(scalar.binding)};`,
				`import initializeSimd, { WasmEngine as SimdEngine } from ${JSON.stringify(simd.binding)};`,
				"const loadVariantFn = async (initializeFn, WasmEngine, wasmUrl) => {",
				"  await initializeFn({ module_or_path: wasmUrl });",
				"  return { createSessionFn: (sessionJson, identitiesJson) => WasmEngine.from_session_json(sessionJson, identitiesJson) };",
				"};",
				"export const loadRustShadowFn = async () => {",
				`  if (WebAssembly.validate(new Uint8Array(${JSON.stringify(simdProbe)}))) {`,
				"    try {",
				`      return await loadVariantFn(initializeSimd, SimdEngine, ${simdUrl});`,
				"    } catch (cause) {",
				'      console.warn("[serakki:rust-shadow] SIMD initialization failed, using scalar WASM", cause);',
				"    }",
				"  }",
				`  return loadVariantFn(initializeScalar, ScalarEngine, ${scalarUrl});`,
				"};",
			].join("\n");
		},
		resolveFileUrl({ referenceId, relativePath }) {
			if (references.has(referenceId))
				return `new URL(${JSON.stringify(relativePath)}, import.meta.url).href`;
		},
	};
};
