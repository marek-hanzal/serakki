import { Effect, Option } from "effect";
import { match } from "ts-pattern";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import { setLineSelectionLockFx } from "~/production-line/fx/setLineSelectionLockFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";
import { LineSelectionUnlocksFx } from "~/production-line/context/LineSelectionUnlocksFx";
import type { LineSelection } from "~/production-line/type/LineSelection";

/** Unlock precedes readiness and releases the old acquisition even when the following attempt blocks. */
export const prepareLineSelectionFx = Effect.fnUntraced(function* <Candidate>({
	pool,
	definitions,
	candidates,
	readLineUidFn,
	runtime,
	origin,
	subjectItemId,
	subject,
	conditionRuntime,
}: {
	readonly pool: LineSelectionPool;
	readonly definitions: ConditionDefinitions;
	readonly candidates: readonly Candidate[];
	readonly readLineUidFn: (candidate: Candidate) => IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly subjectItemId?: string;
	readonly subject?: RuntimeItemSchema.Type;
	readonly conditionRuntime?: RuntimeSchema.Type;
}) {
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const state = match(pool.owner)
		.with(
			{
				type: "item",
			},
			({ itemId, itemUid }) => {
				const slot =
					index?.findSlotFn(runtime.items, itemId) ??
					runtime.items.findIndex(({ id }) => id === itemId);
				const owner = runtime.items[slot];
				return owner?.item.uid === itemUid ? owner : undefined;
			},
		)
		.with(
			{
				type: "space",
			},
			({ execution, spaceUid }) => {
				const owner = runtime.spaceExecutionByInstance?.[execution.space];
				return owner?.generation === execution.generation &&
					runtime.spaceUidByInstance[execution.space] === spaceUid
					? owner
					: undefined;
			},
		)
		.exhaustive();
	if (state === undefined)
		return {
			runtime,
			candidates: [],
		};
	const lock = state.lineSelectionLocks?.[readLineSelectionPoolUidFn(pool.source)];
	if (lock === undefined)
		return {
			runtime,
			candidates,
		};
	if (lock.unlockConditionUid === undefined)
		return {
			runtime,
			candidates: candidates.filter((candidate) => readLineUidFn(candidate) === lock.lineUid),
		};
	const unlocked = yield* evaluateConditionFx({
		explain: false,
		conditionUid: lock.unlockConditionUid,
		definitions,
		origin,
		subjectItemId,
		subject,
		contextRuntime: runtime,
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(conditionRuntime ?? runtime),
		}),
	);
	if (unlocked.active) {
		yield* (yield* LineSelectionUnlocksFx).recordFx(pool, lock);
		return {
			runtime: yield* setLineSelectionLockFx({
				pool,
				runtime,
			}),
			candidates,
		};
	}
	const selected = candidates.find((candidate) => readLineUidFn(candidate) === lock.lineUid);
	return {
		runtime,
		unlockEvaluation: {
			conditionUid: lock.unlockConditionUid,
			definitions,
			runtime: conditionRuntime ?? runtime,
			contextRuntime: runtime,
			origin,
			subjectItemId,
			subject,
			config: Option.getOrUndefined(yield* Effect.serviceOption(GameConfigFx)),
		} satisfies LineSelection.UnlockEvaluation,
		candidates:
			selected === undefined
				? []
				: [
						selected,
					],
	};
});
