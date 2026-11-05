import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { resolveLineInputsFx } from "~/production-input/fx/resolveLineInputsFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace evaluateLineFx {
	export interface Props {
		readonly definitions: evaluateConditionGateFx.Props["definitions"];
		readonly line: LineSchema.Type;
		readonly available?: IdSchema.Type;
		readonly ownerItemId?: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly materialSource?: "buffers" | "world";
		readonly priorInput?: readonly InputRun.Plan[];
		readonly conditionRuntime?: RuntimeSchema.Type;
		readonly conditionOrigin?: BoardLocationSchema.Type;
		readonly subject?: evaluateConditionGateFx.Props["subject"];
		readonly explain?: boolean;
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
export const evaluateLineFx = Effect.fnUntraced(function* ({
	definitions,
	line,
	available,
	ownerItemId,
	executionUid,
	origin,
	runtime,
	materialSource,
	priorInput,
	conditionRuntime,
	conditionOrigin,
	subject,
	explain,
}: evaluateLineFx.Props) {
	const availability = yield* evaluateConditionGateFx({
		definitions,
		conditionUid: available,
		explain,

		origin: conditionOrigin ?? origin,
		subjectItemId: ownerItemId,
		runtime: conditionRuntime ?? runtime,
		contextRuntime: runtime,
		subject,
	});
	// A subject captured for older Conditions cannot supply current-draft Counter affordability.
	const input = yield* resolveLineInputsFx({
		inputs: line.input,
		materialSource,
		priorInput,
		ownerItemId,
		executionUid,
		origin,
		runtime,
		subject:
			conditionRuntime === undefined || conditionRuntime === runtime ? subject : undefined,
	});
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
