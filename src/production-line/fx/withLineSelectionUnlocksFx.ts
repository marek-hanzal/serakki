import { Effect, Option } from "effect";
import { LineSelectionUnlocksFx } from "~/production-line/context/LineSelectionUnlocksFx";
import { setLineSelectionLockFx } from "~/production-line/fx/setLineSelectionLockFx";
import type { LineSelectionLockSchema } from "~/production-line/schema/LineSelectionLockSchema";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

/** Nested attempts share only observed releases; no speculative world state escapes through this scope. */
export const withLineSelectionUnlocksFx = Effect.fnUntraced(function* <A, E, R>(
	program: Effect.Effect<A, E, R>,
) {
	const inherited = yield* Effect.serviceOption(LineSelectionUnlocksFx);
	if (Option.isSome(inherited))
		return yield* program.pipe(Effect.provideService(LineSelectionUnlocksFx, inherited.value));
	const releases: {
		readonly pool: LineSelectionPool;
		readonly lock: LineSelectionLockSchema.Type;
	}[] = [];
	const unlocks: LineSelectionUnlocksFx.Service = {
		recordFx: (pool, lock) =>
			Effect.sync(() => {
				releases.push({
					pool,
					lock,
				});
			}),
		prepareRollbackFx: Effect.sync(() => {
			const retainedCount = releases.length;
			return Effect.sync(() => {
				releases.splice(retainedCount);
			});
		}),
		reapplyFx: (runtime) =>
			Effect.gen(function* () {
				let draft = runtime;
				for (const { pool, lock } of releases)
					draft = yield* setLineSelectionLockFx({
						pool,
						expected: lock,
						runtime: draft,
					});
				return draft;
			}),
	};
	return yield* program.pipe(Effect.provideService(LineSelectionUnlocksFx, unlocks));
});
