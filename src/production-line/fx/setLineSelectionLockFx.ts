import { Effect, Option } from "effect";
import { match } from "ts-pattern";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import type { LineSelectionLockSchema } from "~/production-line/schema/LineSelectionLockSchema";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

const nextLocksFn = ({
	previous,
	key,
	value,
	expected,
}: {
	readonly previous: Readonly<Record<string, LineSelectionLockSchema.Type>> | undefined;
	readonly key: string;
	readonly value: LineSelectionLockSchema.Type | undefined;
	readonly expected: LineSelectionLockSchema.Type | undefined;
}) => {
	const existing = previous?.[key];
	// A rollback may restore this acquisition, but a later Lock is a different object even for the same pair.
	if (expected !== undefined && existing !== expected) return previous;
	if (
		existing?.lineUid === value?.lineUid &&
		existing?.unlockConditionUid === value?.unlockConditionUid
	)
		return previous;
	const next = {
		...previous,
	};
	if (value === undefined) delete next[key];
	else next[key] = value;
	return Object.keys(next).length === 0 ? undefined : next;
};

/** Writes only the captured owner/generation, retaining schedule identity and idempotent no-ops. */
export const setLineSelectionLockFx = Effect.fnUntraced(function* ({
	pool,
	value,
	runtime,
	expected,
}: {
	readonly pool: LineSelectionPool;
	readonly value?: LineSelectionLockSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly expected?: LineSelectionLockSchema.Type;
}) {
	const key = readLineSelectionPoolUidFn(pool.source);
	return yield* match(pool.owner)
		.with(
			{
				type: "item",
			},
			({ itemId, itemUid }) =>
				Effect.gen(function* () {
					const index = Option.getOrUndefined(
						yield* Effect.serviceOption(RuntimeItemIndexFx),
					);
					const slot =
						index?.findSlotFn(runtime.items, itemId) ??
						runtime.items.findIndex(({ id }) => id === itemId);
					const owner = runtime.items[slot];
					if (owner === undefined || owner.item.uid !== itemUid) return runtime;
					const locks = nextLocksFn({
						previous: owner.lineSelectionLocks,
						key,
						value,
						expected,
					});
					if (locks === owner.lineSelectionLocks) return runtime;
					const { lineSelectionLocks: _, ...rest } = owner;
					const items = runtime.items.slice();
					items[slot] = yield* reviseRuntimeItemFx({
						item:
							locks === undefined
								? rest
								: {
										...rest,
										lineSelectionLocks: locks,
									},
					});
					index?.shareTopologyFn(runtime.items, items);
					return {
						...runtime,
						items,
					};
				}),
		)
		.with(
			{
				type: "space",
			},
			({ execution, spaceUid }) =>
				Effect.sync(() => {
					const owner = runtime.spaceExecutionByInstance?.[execution.space];
					if (
						owner === undefined ||
						owner.generation !== execution.generation ||
						runtime.spaceUidByInstance[execution.space] !== spaceUid
					)
						return runtime;
					const locks = nextLocksFn({
						previous: owner.lineSelectionLocks,
						key,
						value,
						expected,
					});
					if (locks === owner.lineSelectionLocks) return runtime;
					const { lineSelectionLocks: _, ...rest } = owner;
					return {
						...runtime,
						spaceExecutionByInstance: {
							...runtime.spaceExecutionByInstance,
							[execution.space]:
								locks === undefined
									? rest
									: {
											...rest,
											lineSelectionLocks: locks,
										},
						},
					};
				}),
		)
		.exhaustive();
});
