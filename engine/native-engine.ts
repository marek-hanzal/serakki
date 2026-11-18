import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";

export const nativeArtifact =
	process.env.SERAKKI_NATIVE_ENGINE_PATH === undefined
		? fileURLToPath(new URL("../.out/engine/native/serakki-engine.node", import.meta.url))
		: resolve(process.env.SERAKKI_NATIVE_ENGINE_PATH);
export const nativeEngineFx = loadNativeGameEngineFx(nativeArtifact);
