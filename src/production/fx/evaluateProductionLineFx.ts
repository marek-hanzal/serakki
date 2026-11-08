import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { resolveLineInputsFx } from "~/production-input/fx/resolveLineInputsFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace evaluateProductionLineFx {
	export interface Props {
		readonly definitions: evaluateConditionGateFx.Props["definitions"];
		readonly line: ProductionLineSchema.Type;
		readonly ownerItemId?: IdSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly conditionRuntime?: RuntimeSchema.Type;
		readonly conditionOrigin?: BoardLocationSchema.Type;
		readonly subject?: evaluateConditionGateFx.Props["subject"];
		readonly explain?: boolean;
	}
	export interface Result {
		readonly availability: evaluateConditionGateFx.Result;
		readonly runWhile: evaluateConditionGateFx.Result;
		readonly input: readonly InputRun.Resolution[];
		readonly plan?: {
			readonly input: readonly InputRun.Plan[];
		};
	}
}

/** Compiles one snapshot's requirements; the caller owns time, mutation and lifecycle. */
export const evaluateProductionLineFx = Effect.fnUntraced(function* ({
	definitions,
	line,
	ownerItemId,
	origin,
	runtime,
	conditionRuntime,
	conditionOrigin,
	subject,
	explain,
}: evaluateProductionLineFx.Props) {
	const availability = yield* evaluateConditionGateFx({
		definitions,
		conditionUid: line.available,
		explain,

		origin: conditionOrigin ?? origin,
		subjectItemId: ownerItemId,
		runtime: conditionRuntime ?? runtime,
		contextRuntime: runtime,
		subject,
	});
	const runWhile = yield* evaluateConditionGateFx({
		definitions,
		conditionUid: line.runWhile,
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
		ownerItemId,
		productionUid: line.uid,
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
				runWhile,
				input,
				plan: undefined,
			} satisfies evaluateProductionLineFx.Result;
		plans.push(resolved.plan);
	}
	return {
		availability,
		runWhile,
		input,
		plan:
			availability.active && runWhile.active
				? {
						input: plans,
					}
				: undefined,
	} satisfies evaluateProductionLineFx.Result;
});
