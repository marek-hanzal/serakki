import { Context, type Effect } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { LineSelectionLockSchema } from "~/production-line/schema/LineSelectionLockSchema";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

/** Observed releases survive ordinary attempt rollback, independently of new Lock Outcomes. */
export class LineSelectionUnlocksFx extends Context.Service<
	LineSelectionUnlocksFx,
	LineSelectionUnlocksFx.Service
>()("LineSelectionUnlocksFx") {}

export namespace LineSelectionUnlocksFx {
	export interface Service {
		readonly recordFx: (
			pool: LineSelectionPool,
			lock: LineSelectionLockSchema.Type,
		) => Effect.Effect<void>;
		/** Prepares discarding releases recorded after the current settlement boundary. */
		readonly prepareRollbackFx: Effect.Effect<Effect.Effect<void>>;
		readonly reapplyFx: (runtime: RuntimeSchema.Type) => Effect.Effect<RuntimeSchema.Type>;
	}
}
