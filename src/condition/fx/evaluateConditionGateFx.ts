import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { Effect } from "effect";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readStaticConditionResultFn } from "~/condition/fn/readStaticConditionResultFn";

export namespace evaluateConditionGateFx {
	export interface Props {
		readonly definitions: evaluateConditionFx.Props["definitions"];
		readonly allow: IdSchema.Type;
		readonly veto: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
		readonly origin?: BoardLocationSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
	}
	export interface Result {
		readonly active: boolean;
		readonly allow: evaluateConditionFx.Result;
		readonly veto: evaluateConditionFx.Result;
	}
}

/** Both sides use the same immutable snapshot; a positive veto wins over permission. */
export const evaluateConditionGateFx = Effect.fnUntraced(function* ({
	definitions,
	allow,
	veto,
	runtime,
	contextRuntime,
	subject,
	origin,
	subjectItemId,
}: evaluateConditionGateFx.Props) {
	// Constant permission and veto have no runtime dependencies. A mismatched
	// supplied subject still goes through the allow evaluator's original error.
	if (subject === undefined || subject.id === subjectItemId) {
		const permission = readStaticConditionResultFn({
			definitions,
			conditionUid: allow,
		});
		const prohibition = readStaticConditionResultFn({
			definitions,
			conditionUid: veto,
		});
		if (permission !== undefined && prohibition !== undefined)
			return {
				active: permission.active && !prohibition.active,
				allow: permission,
				veto: prohibition,
			};
	}
	const context = {
		definitions,
		origin,
		subjectItemId,
		contextRuntime,
		subject,
	};
	const result = yield* Effect.gen(function* () {
		const permission = yield* evaluateConditionFx({
			...context,
			conditionUid: allow,
		});
		const prohibition = yield* evaluateConditionFx({
			...context,
			conditionUid: veto,
		});
		return {
			active: permission.active && !prohibition.active,
			allow: permission,
			veto: prohibition,
		} satisfies evaluateConditionGateFx.Result;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return result;
});
