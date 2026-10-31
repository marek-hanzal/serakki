import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { resolveInputRunFx } from "~/production-input/fx/resolveInputRunFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace evaluateLineFx {
	export interface Props {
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
	line,
	ownerItemId,
	executionUid,
	origin,
	runtime,
}: evaluateLineFx.Props) {
	const availability = yield* evaluateConditionGateFx({
		allow: line.enable,
		veto: line.disable,
		origin,
		subjectItemId: ownerItemId,
		runtime,
	});
	const input: InputRun.Resolution[] = [];
	const reservedUnits = new Map<IdSchema.Type, number>();
	for (const [inputIndex, configuredInput] of line.input.entries()) {
		const resolved = yield* resolveInputRunFx({
			input: configuredInput,
			inputIndex,
			ownerItemId,
			executionUid,
			reservedUnits,
			runtime,
		});
		input.push(resolved);
		if (resolved.plan?.units !== undefined)
			reservedUnits.set(
				resolved.plan.units.itemId,
				(reservedUnits.get(resolved.plan.units.itemId) ?? 0) + resolved.plan.units.cost,
			);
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
