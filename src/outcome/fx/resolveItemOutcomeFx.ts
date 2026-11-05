import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { match } from "ts-pattern";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Effect } from "effect";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { rollQuantityFx } from "./rollQuantityFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { resolveDropTargetFx } from "./resolveDropTargetFx";

/** A rejected item consumes no quantity randomness and is never replaced. */
export const resolveItemOutcomeFx = Effect.fnUntraced(function* ({
	definitions,
	outcome,
	origin,
	contextRuntime,
	subject,
	subjectItemId,
	interactionTargetItemId,
}: {
	readonly definitions: evaluateConditionFx.Props["definitions"];
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "item";
		}
	>;
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
	readonly subject?: RuntimeItemSchema.Type;
	readonly subjectItemId?: IdSchema.Type;
	readonly interactionTargetItemId?: IdSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	const conditions = readOutcomeConditionsFn(outcome);
	if (
		conditions !== undefined &&
		!(yield* evaluateConditionGateFx({
			definitions,
			origin,
			allow: conditions.enable,
			veto: conditions.disable,
			runtime,
			subjectItemId,

			contextRuntime,
			subject,
		})).active
	)
		return undefined;

	const destination = yield* match(outcome.destination)
		.with(undefined, () => Effect.succeed(undefined))
		.with("previous", () =>
			Effect.succeed({
				type: "previous",
				space: runtime.previousSpace,
			} satisfies ResolvedOutcome.DropDestination),
		)
		.with(
			{
				type: "space",
			},
			(destination) => Effect.succeed(destination),
		)
		.with(
			{
				type: "inventory",
			},
			(destination) =>
				Effect.gen(function* () {
					const { ownerItemId, reason } = match(destination.owner)
						.returnType<{
							ownerItemId: IdSchema.Type | undefined;
							reason: OutcomeContextError["reason"];
						}>()
						.with("self", () => ({
							ownerItemId: subjectItemId,
							reason: "missing-self",
						}))
						.with("interaction-target", () => ({
							ownerItemId: interactionTargetItemId,
							reason: "missing-interaction-target",
						}))
						.exhaustive();
					if (ownerItemId === undefined)
						return yield* new OutcomeContextError({
							reason,
						});
					return {
						type: "inventory",
						owner: destination.owner,
						spaceUid: destination.spaceUid,
						ownerItemId,
					} satisfies ResolvedOutcome.DropDestination;
				}),
		)
		.exhaustive();
	return yield* match(outcome)
		.with(
			{
				subject: "self",
			},
			(outcome) =>
				Effect.gen(function* () {
					if (subjectItemId === undefined)
						return yield* new OutcomeContextError({
							reason: "missing-self",
						});
					return {
						type: "self-drop",
						ownerItemId: subjectItemId,
						placement: outcome.placement,
						destination,
					} satisfies ResolvedOutcome.SelfDrop;
				}),
		)
		.with(
			{
				subject: "item",
			},
			(outcome) =>
				Effect.gen(function* () {
					return {
						type: "item",
						itemUid: outcome.itemUid,
						placement: outcome.placement,
						destination,
						position: outcome.position,
						target:
							outcome.target === undefined
								? undefined
								: yield* resolveDropTargetFx({
										target: outcome.target,
										origin,
									}),
						quantity: yield* rollQuantityFx({
							quantity: outcome.quantity,
						}),
					} satisfies ResolvedOutcome.Item;
				}),
		)
		.exhaustive();
});
