import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";

/** Projects the selected host's optional native picker capability. */
export const GameDirectorySelectionAvailableAtom = RendererCommandRuntime.atom(
	Effect.map(
		GameDirectorySelection,
		(selection) => selection.selectImportDirectoryFx !== undefined,
	),
);
