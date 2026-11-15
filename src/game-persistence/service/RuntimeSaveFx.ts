import { Context, type Effect } from "effect";

import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

interface RuntimeSaveFxService {
	/** Writes an explicit snapshot under the autosave lock, even when unchanged. */
	readonly saveSnapshotFx: (
		writeFx: (
			checkpoint: CheckpointSchema.Type,
			metadata: RuntimeSaveFx.Metadata,
		) => Effect.Effect<void, unknown>,
	) => Effect.Effect<void, unknown>;
	/** Stops autosave work and prevents final session disposal from writing state. */
	readonly discard: Effect.Effect<void, never, never>;
	/** Persists the latest committed runtime immediately. */
	readonly flush: Effect.Effect<void, unknown, never>;
}

/** UI/session save coordinator. Gameplay code never depends on this service. */
export class RuntimeSaveFx extends Context.Service<RuntimeSaveFx, RuntimeSaveFxService>()(
	"RuntimeSaveFx",
) {
	//
}

export namespace RuntimeSaveFx {
	export interface Metadata {
		/** Sequence captured atomically with this exact persisted Runtime snapshot. */
		readonly sequence: number;
	}
}
