import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

/** Selects a native source without admitting a catalog mutation. */
export const selectGameDirectoryImportFileAtom = RendererCommandRuntime.fn((_: void) =>
	Effect.gen(function* () {
		const storage = yield* GameDirectoryStorage;
		if (storage.selectImportFileFx === undefined)
			return yield* Effect.fail(new Error("GameDirectory file selection is unavailable."));
		return yield* storage.selectImportFileFx;
	}),
);
