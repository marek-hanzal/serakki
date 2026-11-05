import { Effect } from "effect";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { applyCounterInputPlanFx } from "~/production-input/fx/applyCounterInputPlanFx";
import { discardRuntimeItemOwnedStateFx } from "~/game-runtime/fx/discardRuntimeItemOwnedStateFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";

/** Payments precede destructive material cleanup; Reserve is an instantaneous presence requirement. */
export const applyImmediateLineInputsFx = Effect.fnUntraced(function* ({
	lines,
	runtime,
}: {
	readonly lines: readonly {
		readonly input: readonly InputRun.Plan[];
		readonly ownerItemId?: string;
		readonly executionUid: string;
	}[];
	readonly runtime: RuntimeSchema.Type;
}) {
	let draft = runtime;
	const facts: EngineFact[] = [];
	if (lines.every(({ input }) => input.length === 0))
		return {
			runtime,
			facts,
		};
	for (const { input, ownerItemId, executionUid } of lines) {
		for (const [inputIndex, plan] of input.entries()) {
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
	}
	// Validate the complete presence cohort before any ownership tree is destroyed.
	const claimed = new Set<string>();
	for (const { input, ownerItemId, executionUid } of lines) {
		for (const [inputIndex, plan] of input.entries()) {
			if (plan.type !== "materials") continue;
			for (const { itemId } of plan.item) {
				const item = draft.items.find(({ id }) => id === itemId);
				if (claimed.has(itemId) || item?.location.scope !== "board")
					return yield* new InputRunPlanInvalidError({
						ownerItemId,
						executionUid,
						inputIndex,
						itemId,
					});
				claimed.add(itemId);
			}
		}
	}
	for (const { input, ownerItemId, executionUid } of lines) {
		for (const [inputIndex, plan] of input.entries()) {
			if (plan.type !== "materials" || plan.mode === "reserve") continue;
			for (const { itemId } of plan.item) {
				const item = draft.items.find(({ id }) => id === itemId);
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
	}
	return {
		runtime: draft,
		facts,
	};
});
