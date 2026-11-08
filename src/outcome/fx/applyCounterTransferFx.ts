import { Effect } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ReplacementCounterSource } from "~/outcome/type/ReplacementCounterSource";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";

/** Initialize only the exact unpublished successor; ordinary Self is never rebound. */
export const applyCounterTransferFx = Effect.fnUntraced(function* ({
	runtime,
	outcome,
	replacement,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly outcome: ResolvedOutcome.CounterTransfer;
	readonly replacement?: ReplacementCounterSource;
}) {
	if (replacement === undefined || replacement.source.id !== outcome.ownerItemId) return runtime;
	const counter = replacement.source.counters?.[outcome.counterUid];
	if (
		counter === undefined ||
		!Object.hasOwn(replacement.source.counters ?? {}, outcome.counterUid)
	)
		return runtime;
	const index = runtime.items.findIndex(({ id }) => id === replacement.successorId);
	const successor = runtime.items[index];
	if (successor === undefined) return runtime;
	yield* assertItemAvailableFx(successor);
	const items = runtime.items.slice();
	items[index] = {
		...successor,
		counters: {
			...successor.counters,
			[outcome.counterUid]: {
				...counter,
			},
		},
	};
	return {
		...runtime,
		items,
	};
});
