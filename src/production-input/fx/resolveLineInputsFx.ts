import { Effect } from "effect";
import { match } from "ts-pattern";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { resolveCounterInputFx } from "~/production-input/fx/resolveCounterInputFx";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { resolveQueryMaterialInputsFn } from "~/production-input/fn/resolveQueryMaterialInputsFn";

export namespace resolveLineInputsFx {
	export interface Props {
		readonly inputs: readonly InputSchema.Type[];
		readonly ownerItemId?: string;
		readonly executionUid: string;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		/** Exact subject from this input Runtime, never from an older Condition snapshot. */
		readonly subject?: RuntimeItemSchema.Type;
		readonly priorInput?: readonly InputRun.Plan[];
	}
	export type Result = readonly InputRun.Resolution[];
}

/** One input plan shares a temporary Counter budget; no funds or material move during reads. */
export const resolveLineInputsFx = Effect.fnUntraced(function* ({
	inputs,
	ownerItemId,
	origin,
	runtime,
	subject,
	priorInput = [],
}: resolveLineInputsFx.Props) {
	if (inputs.length === 0) return [];
	const materials = inputs.some(({ type }) => type === "materials")
		? resolveQueryMaterialInputsFn({
				inputs,
				priorInput,
				ownerItemId,
				origin,
				runtime,
			})
		: undefined;
	const spent = new Map<string, number>();
	for (const plan of priorInput) {
		if (plan.type !== "counter") continue;
		const key = JSON.stringify([
			plan.itemId,
			plan.itemUid,
			plan.counterUid,
		]);
		spent.set(key, (spent.get(key) ?? 0) + Math.round(plan.cost * 100));
	}
	const resolved: InputRun.Resolution[] = [];
	for (const [inputIndex, input] of inputs.entries()) {
		const result = yield* match(input)
			.with(
				{
					type: "materials",
				},
				() => Effect.succeed(materials?.get(inputIndex)),
			)
			.with(
				{
					type: "counter",
				},
				(input) =>
					resolveCounterInputFx({
						input,
						subjectItemId: ownerItemId,
						subject,
						origin,
						runtime,
						spent,
					}),
			)
			.exhaustive();
		if (result === undefined)
			return yield* Effect.die(new Error("Material allocation is missing."));
		if (result.plan?.type === "counter") {
			const plan = result.plan;
			const key = JSON.stringify([
				plan.itemId,
				plan.itemUid,
				plan.counterUid,
			]);
			spent.set(key, (spent.get(key) ?? 0) + Math.round(plan.cost * 100));
		}
		resolved.push(result);
	}
	return resolved satisfies resolveLineInputsFx.Result;
});
