import type { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { Context, type Effect, type Stream } from "effect";

import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { GameRandomFx } from "~/game-random/context/GameRandomFx";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

/** Internal mutable transition store used only by dedicated runtime services. */
export class RuntimeStoreFx extends Context.Service<RuntimeStoreFx, RuntimeStoreFx.Service>()(
	"RuntimeStoreFx",
) {
	//
}

export namespace RuntimeStoreFx {
	export interface Service {
		readonly read: Effect.Effect<CommittedTransitionSchema.Type, never, never>;
		/** Captures the committed publication and outside-rollback cursor under the write lock. */
		readonly readCheckpoint: Effect.Effect<CheckpointSchema.Type>;
		/** Synchronous snapshot reserved for explicitly synchronous renderer boundaries. */
		readonly readUnsafeFn: () => CommittedTransitionSchema.Type;
		/** Replays the latest transition, then every later commit in order. */
		readonly changes: Stream.Stream<CommittedTransitionSchema.Type>;
		readonly modifyEffectFx: <Result, Error, Requirements>(
			updateFx: (transition: CommittedTransitionSchema.Type) => Effect.Effect<
				readonly [
					Result,
					CommittedTransitionSchema.Type,
				],
				Error,
				Requirements
			>,
			/** Optional admission under the write lock; accepted draft and assignment settle atomically. */
			onCommitFn?: () => boolean,
		) => Effect.Effect<
			Result,
			Error,
			Exclude<Requirements, GameRandomFx | RuntimeIdAllocatorFx>
		>;
	}
}
