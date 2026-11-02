import { Effect, Option } from "effect";
import { match } from "ts-pattern";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { LineSelectionLockConflictError } from "~/outcome/error/LineSelectionLockConflictError";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import { setLineSelectionLockFx } from "~/production-line/fx/setLineSelectionLockFx";

/** Retired owners cannot regain locks; repeating the exact active Lock is a true no-op. */
export const applyLockOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	runtime,
}: {
	readonly outcome: ResolvedOutcome.Lock;
	readonly runtime: RuntimeSchema.Type;
}) {
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const state = match(outcome.pool.owner)
		.with(
			{
				type: "item",
			},
			({ itemId, itemUid }) => {
				const slot =
					index?.findSlotFn(runtime.items, itemId) ??
					runtime.items.findIndex(({ id }) => id === itemId);
				const item = runtime.items[slot];
				return item?.item.uid === itemUid ? item : undefined;
			},
		)
		.with(
			{
				type: "space",
			},
			({ execution, spaceUid }) => {
				const state = runtime.spaceExecutionByInstance?.[execution.space];
				return state?.generation === execution.generation &&
					runtime.spaceUidByInstance[execution.space] === spaceUid
					? state
					: undefined;
			},
		)
		.exhaustive();
	if (state === undefined) return runtime;
	const previous = state.lineSelectionLocks?.[readLineSelectionPoolUidFn(outcome.pool.source)];
	const requested = {
		lineUid: outcome.lineUid,
		unlockConditionUid: outcome.unlockConditionUid,
	};
	if (previous !== undefined) {
		if (
			previous.lineUid === requested.lineUid &&
			previous.unlockConditionUid === requested.unlockConditionUid
		)
			return runtime;
		return yield* new LineSelectionLockConflictError({
			pool: outcome.pool,
			previous,
			requested,
		});
	}
	return yield* setLineSelectionLockFx({
		pool: outcome.pool,
		value: requested,
		runtime,
	});
});
