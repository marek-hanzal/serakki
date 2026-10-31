import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { resolveInputRunFn } from "~/production-input/fn/resolveInputRunFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace evaluateLineFx {
	export interface Props {
		readonly definitions: evaluateConditionGateFx.Props["definitions"];
		readonly line: LineSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
	export interface Result {
		readonly availability: evaluateConditionGateFx.Result;
		readonly input: readonly InputRun.Resolution[];
		readonly plan?: {
			readonly input: readonly InputRun.Plan[];
		};
	}
}

/** Compiles one snapshot's requirements; the caller owns time, mutation and lifecycle. */
export const evaluateLineFx = Effect.fn("evaluateLineFx")(function* ({
	definitions,
	line,
	ownerItemId,
	executionUid,
	origin,
	runtime,
}: evaluateLineFx.Props) {
	const availability = yield* evaluateConditionGateFx({
		definitions,
		allow: line.enable,
		veto: line.disable,
		origin,
		subjectItemId: ownerItemId,
		runtime,
	});
	const input: InputRun.Resolution[] = [];
	for (const [inputIndex, configuredInput] of line.input.entries()) {
		const resolved = resolveInputRunFn({
			input: configuredInput,
			inputIndex,
			ownerItemId,
			executionUid,
			runtime,
		});
		input.push(resolved);
	}
	const plans: InputRun.Plan[] = [];
	for (const resolved of input) {
		if (!resolved.resolution.ready || resolved.plan === undefined)
			return {
				availability,
				input,
				plan: undefined,
			} satisfies evaluateLineFx.Result;
		plans.push(resolved.plan);
	}
	return {
		availability,
		input,
		plan: availability.active
			? {
					input: plans,
				}
			: undefined,
	} satisfies evaluateLineFx.Result;
});
