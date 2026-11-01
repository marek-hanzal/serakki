import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { Effect } from "effect";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import { match } from "ts-pattern";
import type { SpaceOutcomeSchema } from "~/outcome/schema/SpaceOutcomeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

export const resolveSpaceOutcomeFx = Effect.fn("resolveSpaceOutcomeFx")(function* ({
	definitions,
	outcome,
	ownerItemId,
	origin,
	contextRuntime,
	subject,
}: {
	readonly definitions: evaluateConditionFx.Props["definitions"];
	readonly ownerItemId?: IdSchema.Type;
	readonly outcome: SpaceOutcomeSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
	readonly subject?: RuntimeItemSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	if (
		!(yield* evaluateConditionGateFx({
			definitions,
			origin,
			allow: outcome.enable,
			veto: outcome.disable,
			runtime,
			subjectItemId: ownerItemId,

			contextRuntime,
			subject,
		})).active
	)
		return undefined;
	return yield* match(outcome.space)
		.with("previous", () => {
			const space = runtime.previousSpace;
			return Effect.succeed(
				space === undefined
					? undefined
					: ({
							type: "space",
							space,
						} satisfies ResolvedOutcome.Space),
			);
		})
		.with(
			{
				type: "inventory",
			},
			({ spaceUid }) =>
				ownerItemId === undefined
					? Effect.fail(
							new OutcomeContextError({
								reason: "missing-self",
							}),
						)
					: Effect.succeed({
							type: "inventory",
							ownerItemId,
							spaceUid,
						} satisfies ResolvedOutcome.Inventory),
		)
		.with(
			{
				type: "space",
			},
			({ spaceUid }) =>
				Effect.succeed({
					type: "space",
					space: readSpaceInstanceIdFn({
						spaceUid,
					}),
					spaceUid,
				} satisfies ResolvedOutcome.Space),
		)
		.exhaustive();
});
