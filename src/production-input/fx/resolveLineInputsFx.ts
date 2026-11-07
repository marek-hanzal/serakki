import { Effect } from "effect";
import { NonExhaustiveError } from "ts-pattern";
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
		readonly productionUid: string;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		/** Exact subject from this input Runtime, never from an older Condition snapshot. */
		readonly subject?: RuntimeItemSchema.Type;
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
}: resolveLineInputsFx.Props) {
	if (inputs.length === 0) return [];
	const materials = inputs.some(({ type }) => type === "materials")
		? resolveQueryMaterialInputsFn({
				inputs,
				ownerItemId,
				origin,
				runtime,
			})
		: undefined;
	const spent = new Map<string, number>();
	const resolved: InputRun.Resolution[] = [];
	for (const [inputIndex, input] of inputs.entries()) {
		let result: InputRun.Resolution | undefined;
		switch (input.type) {
			case "materials":
				result = materials?.get(inputIndex);
				break;
			case "counter":
				result = yield* resolveCounterInputFx({
					input,
					subjectItemId: ownerItemId,
					subject,
					runtime,
					spent,
				});
				break;
			default:
				throw new NonExhaustiveError(input satisfies never);
		}
		if (result === undefined)
			return yield* Effect.die(new Error("Material allocation is missing."));
		const plan = result.plan;
		if (plan !== undefined) {
			switch (plan.type) {
				case "counter":
					spent.set(
						plan.counterUid,
						(spent.get(plan.counterUid) ?? 0) + Math.round(plan.cost * 100),
					);
					break;
				case "materials":
					break;
				default:
					throw new NonExhaustiveError(plan satisfies never);
			}
		}
		resolved.push(result);
	}
	return resolved satisfies resolveLineInputsFx.Result;
});
