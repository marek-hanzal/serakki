import { fileURLToPath } from "node:url";
import { loadNativeRustEngineFn } from "~/game-worker-shadow/fn/loadNativeRustEngineFn";

export const RustEngine = loadNativeRustEngineFn(
	fileURLToPath(new URL("../.out/engine-rust/native/serakki-engine.node", import.meta.url)),
);
