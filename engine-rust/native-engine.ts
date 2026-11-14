import { fileURLToPath } from "node:url";
import { loadNativeRustEngineFn } from "~/game-worker-shadow/fn/loadNativeRustEngineFn";
import { match } from "ts-pattern";

const artifact = match(process.env.SERAKKI_NATIVE_ENGINE_BINDING)
	.with(undefined, "rust", () => "../.out/engine-rust/native/serakki-engine.node")
	.with("cpp", () => "../.out/engine-cpp/native/serakki-engine.node")
	.otherwise(() => {
		throw new Error("SERAKKI_NATIVE_ENGINE_BINDING must be rust or cpp");
	});

export const RustEngine = loadNativeRustEngineFn(fileURLToPath(new URL(artifact, import.meta.url)));
