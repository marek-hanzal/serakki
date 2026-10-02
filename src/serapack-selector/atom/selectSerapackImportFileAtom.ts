import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";

/** Selects a native source without admitting a catalog mutation. */
export const selectSerapackImportFileAtom = RendererCommandRuntime.fn((_: void) =>
	Effect.gen(function* () {
		const storage = yield* SerapackStorage;
		if (storage.selectImportFileFx === undefined)
			return yield* Effect.fail(new Error("Serapack file selection is unavailable."));
		return yield* storage.selectImportFileFx;
	}),
);
