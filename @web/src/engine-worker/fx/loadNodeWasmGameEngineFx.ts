import { Effect, FileSystem, Path } from "effect";
import { URL } from "node:url";
import { NodeEngineWasmUrl } from "~web/engine-worker/constant/NodeEngineWasmUrl";
import { createWasmGameEngineFx } from "~web/engine-worker/fx/createWasmGameEngineFx";

/** Web's Node tests acquire the exact emitted WASM image through their filesystem owner. */
export const loadNodeWasmGameEngineFx = Effect.fn("loadNodeWasmGameEngineFx")(function* () {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const filename = yield* path.fromFileUrl(new URL(NodeEngineWasmUrl));
	const bytes = yield* fileSystem.readFile(filename);
	// DOM tests use another ArrayBuffer realm than Node's filesystem buffers.
	return yield* createWasmGameEngineFx(Uint8Array.from(bytes));
});
