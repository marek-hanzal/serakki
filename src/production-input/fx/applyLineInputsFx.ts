import { Effect } from "effect";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { applyCounterInputPlanFx } from "~/production-input/fx/applyCounterInputPlanFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";

/** Exact payments precede permanent Material removal in the caller's atomic draft. */
export const applyLineInputsFx = Effect.fnUntraced(function* ({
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
	// Validate the complete disjoint cohort before any Inventory tree is destroyed.
	const claimed = new Set<string>();
	for (const { input, ownerItemId, executionUid } of lines) {
		for (const [inputIndex, plan] of input.entries()) {
			if (plan.type !== "materials") continue;
			for (const { itemId } of plan.item) {
				const item = draft.items.find(({ id }) => id === itemId);
				if (claimed.has(itemId) || item === undefined)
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
			if (plan.type !== "materials") continue;
			for (const { itemId } of plan.item) {
				const item = draft.items.find(({ id }) => id === itemId);
				if (item === undefined)
					return yield* new InputRunPlanInvalidError({
						ownerItemId,
						executionUid,
						inputIndex,
						itemId,
					});
				const removed = yield* removeRuntimeItemIdentityFx({
					item,
					runtime: draft,
				});
				draft = removed.runtime;
				facts.push(...removed.events, {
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
