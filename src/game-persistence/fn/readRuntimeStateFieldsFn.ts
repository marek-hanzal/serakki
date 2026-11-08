import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

/** Save and diagnostics share world fields; each owns its Item projection and population. */
export const readRuntimeStateFieldsFn = (runtime: RuntimeSchema.Type) =>
	({
		entrySeen: runtime.entrySeen ?? false,
		time: runtime.time,
		...(runtime.spaceSimulationCursor === undefined
			? {}
			: {
					spaceSimulationCursor: runtime.spaceSimulationCursor,
				}),
		...(runtime.atmosphereBySpace === undefined
			? {}
			: {
					atmosphereBySpace: runtime.atmosphereBySpace,
				}),
		cheats: {
			...runtime.cheats,
		},
		currentSpace: runtime.currentSpace,
		...(runtime.currentPlaylistUid === undefined
			? {}
			: {
					currentPlaylistUid: runtime.currentPlaylistUid,
				}),
		...(runtime.previousSpace === undefined
			? {}
			: {
					previousSpace: runtime.previousSpace,
				}),
		spaceUidByInstance: runtime.spaceUidByInstance,
	}) satisfies Omit<StateSchema.Type, "items" | "jobs">;
