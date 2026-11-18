import { Effect, FileSystem, Path } from "effect";
import { NodeEngineWasmUrl } from "~web/engine-worker/constant/NodeEngineWasmUrl";
import { createWasmGameEngineFx } from "~web/engine-worker/fx/createWasmGameEngineFx";

/** Node CLI and authoring acquire the exact emitted image through their filesystem owner. */
export const loadNodeWasmGameEngineFx = Effect.fn("loadNodeWasmGameEngineFx")(function* () {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const filename = yield* path.fromFileUrl(new URL(NodeEngineWasmUrl));
	const bytes = yield* fileSystem.readFile(filename);
	return yield* createWasmGameEngineFx(bytes);
});
