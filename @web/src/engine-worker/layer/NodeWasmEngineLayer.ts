import { Effect, FileSystem, Layer, Path } from "effect";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { loadNodeWasmGameEngineFx } from "~web/engine-worker/fx/loadNodeWasmGameEngineFx";

/** One lazy compiled image per Node host; no C++ world is shared between callers. */
export const NodeWasmEngineLayer = Layer.effect(
	EngineImage,
	Effect.gen(function* () {
		const fileSystem = yield* FileSystem.FileSystem;
		const path = yield* Path.Path;
		const loadFx = yield* Effect.cached(
			loadNodeWasmGameEngineFx().pipe(
				Effect.provideService(FileSystem.FileSystem, fileSystem),
				Effect.provideService(Path.Path, path),
			),
		);
		return {
			loadFx,
		};
	}),
);
