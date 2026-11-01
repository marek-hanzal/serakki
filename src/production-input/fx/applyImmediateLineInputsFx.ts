import { Effect } from "effect";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { applyCounterInputPlanFx } from "~/production-input/fx/applyCounterInputPlanFx";
import { discardRuntimeItemOwnedStateFx } from "~/game-runtime/fx/discardRuntimeItemOwnedStateFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";

/** Payments precede destructive material cleanup; Reserve is an instantaneous presence requirement. */
export const applyImmediateLineInputsFx = Effect.fn("applyImmediateLineInputsFx")(function* ({
	input,
	ownerItemId,
	executionUid,
	runtime,
}: {
	readonly input: readonly InputRun.Plan[];
	readonly ownerItemId: string;
	readonly executionUid: string;
	readonly runtime: RuntimeSchema.Type;
}) {
	let draft = runtime;
	const facts: EngineFact[] = [];
	const indexed = [
		...input.entries(),
	];
	for (const [inputIndex, plan] of indexed) {
		if (plan.type !== "counter") continue;
		const paid = yield* applyCounterInputPlanFx({
			plan,
			ownerItemId,
			executionUid,
			inputIndex,
			runtime: draft,
		});
		draft = paid.runtime;
		facts.push(...paid.events);
	}
	for (const [inputIndex, plan] of indexed) {
		if (plan.type !== "materials" || plan.mode === "reserve") continue;
		for (const { itemId } of plan.item) {
			const item = draft.items.find((item) => item.id === itemId);
			if (item?.location.scope !== "board")
				return yield* new InputRunPlanInvalidError({
					ownerItemId,
					executionUid,
					inputIndex,
					itemId,
				});
			const discarded = yield* discardRuntimeItemOwnedStateFx({
				ownerItemId: item.id,
				runtime: draft,
			});
			const removed = yield* removeRuntimeItemIdentityFx({
				item,
				runtime: discarded.runtime,
			});
			draft = removed.runtime;
			facts.push(...discarded.events, ...removed.events, {
				type: "item:consumed",
				space: item.location.space,
				sourceItemId: item.id,
				itemUid: item.item.uid,
				sourceLocation: item.location,
			});
		}
	}
	return {
		runtime: draft,
		facts,
	};
});
