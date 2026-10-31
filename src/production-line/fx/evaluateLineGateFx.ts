import { Effect } from "effect";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace evaluateLineGateFx {
	export interface Props {
		readonly allow: IdSchema.Type;
		readonly veto: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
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
export const evaluateLineGateFx = Effect.fn("evaluateLineGateFx")(function* ({
	allow,
	veto,
	runtime,
	origin,
	subjectItemId,
}: evaluateLineGateFx.Props) {
	const context = {
		origin,
		subjectItemId,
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
		} satisfies evaluateLineGateFx.Result;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return result;
});
