/** Immutable source/build URL; the Node asset plugin emits the same image beside each bundle. */
export const NodeEngineWasmUrl = new URL(
	"../../../../.out/engine/wasm/serakki-engine.wasm",
	import.meta.url,
).href;
