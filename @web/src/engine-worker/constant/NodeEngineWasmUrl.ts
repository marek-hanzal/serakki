/** Immutable source/build URL; the Node asset plugin emits the same image beside each bundle. */
export const NodeEngineWasmUrl = new URL(
	"../../../../@wasm/.out/release/wasm/wasm32/release/serakki-engine.wasm",
	import.meta.url,
).href;
