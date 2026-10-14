import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";

/** Selects a native source without admitting a catalog mutation. */
export const selectGameDirectoryImportFileAtom = RendererCommandRuntime.fn((_: void) =>
	Effect.gen(function* () {
		const storage = yield* GameDirectorySelection;
		if (storage.selectImportDirectoryFx === undefined)
			return yield* Effect.fail(new Error("GameDirectory file selection is unavailable."));
		return yield* storage.selectImportDirectoryFx;
	}),
);

export const GameDirectorySelectionAvailableAtom = RendererCommandRuntime.atom(
	Effect.map(
		GameDirectorySelection,
		(selection) => selection.selectImportDirectoryFx !== undefined,
	),
);
