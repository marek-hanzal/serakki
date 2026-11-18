import { URL as NodeURL } from "node:url";

/** A Node URL keeps DOM-based tests outside Vite's browser asset-URL rewriting. */
export const NodeEngineWasmUrl = new NodeURL(
	"../../../../@wasm/.out/release/wasm/wasm32/release/serakki-engine.wasm",
	import.meta.url,
).href;
