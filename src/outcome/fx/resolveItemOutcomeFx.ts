import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { match } from "ts-pattern";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import { Effect } from "effect";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { rollQuantityFx } from "./rollQuantityFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Resolve destination and quantity only after the table admits this Item outcome. */
export const resolveItemOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	origin,
	subjectItemId,
	interactionTargetItemId,
}: {
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "item";
		}
	>;
	readonly origin: BoardLocationSchema.Type;
	readonly subjectItemId?: IdSchema.Type;
	readonly interactionTargetItemId?: IdSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();

	const destination = yield* match(outcome.destination)
		.with(
			{
				type: "parent",
			},
			() =>
				Effect.succeed({
					type: "parent",
					originSpace: origin.space,
				} satisfies ResolvedOutcome.DropDestination),
		)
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
						target: outcome.target,
						quantity: yield* rollQuantityFx({
							quantity: outcome.quantity,
						}),
					} satisfies ResolvedOutcome.Item;
				}),
		)
		.exhaustive();
});
