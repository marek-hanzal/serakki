import { Effect } from "effect";
import { InputContextError } from "~/production-input/error/InputContextError";
import { match } from "ts-pattern";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { resolveInputRunFn } from "~/production-input/fn/resolveInputRunFn";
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
		readonly materialSource?: "buffers" | "world";
		readonly priorInput?: readonly InputRun.Plan[];
	}
	export type Result = readonly InputRun.Resolution[];
}

/** One input plan shares a temporary Counter budget; no funds or material move during reads. */
export const resolveLineInputsFx = Effect.fnUntraced(function* ({
	inputs,
	ownerItemId,
	executionUid,
	origin,
	runtime,
	subject,
	materialSource = "buffers",
	priorInput = [],
}: resolveLineInputsFx.Props) {
	if (materialSource === "buffers" && ownerItemId === undefined)
		return yield* new InputContextError({
			executionUid,
		});
	if (inputs.length === 0) return [];
	const materials =
		materialSource === "world" && inputs.some(({ type }) => type === "materials")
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
				(input) => {
					const world = materials?.get(inputIndex);
					if (world !== undefined) return Effect.succeed(world);
					if (ownerItemId === undefined)
						return Effect.fail(
							new InputContextError({
								executionUid,
							}),
						);
					return Effect.succeed(
						resolveInputRunFn({
							input,
							inputIndex,
							ownerItemId,
							executionUid,
							runtime,
						}),
					);
				},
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
