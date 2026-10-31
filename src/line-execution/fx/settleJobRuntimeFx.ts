import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { hasOwnerStackOutcomeFn } from "~/outcome/fn/hasOwnerStackOutcomeFn";
import { Effect } from "effect";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { releaseOwnerInputsFx } from "~/production-input/fx/releaseOwnerInputsFx";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { ReservedRuntimeItemSchema } from "~/game-runtime/schema/ReservedRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";

import type { planBestEffortDropPlacementFx } from "~/item-placement/fx/planBestEffortDropPlacementFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import { releaseJobReservationsFx } from "./releaseJobReservationsFx";

const emptyOutcome = {
	roll: [],
} satisfies resolveOutcomeTableFx.Result;

export namespace settleJobRuntimeFx {
	export interface Props {
		readonly job: JobSchema.Type;
		/** Completion/abort input, retaining the job ancestry before it was detached. */
		readonly ownershipRuntime: RuntimeSchema.Type;
		readonly owner: RuntimeItemSchema.Type;
		readonly lineOutcome?: OutcomeTableSchema.Type;
		readonly ownerExit?: {
			readonly cause: "expired" | "depleted";
			readonly overflow?: "discard";
		};
		readonly reservations: readonly ReservedRuntimeItemSchema.Type[];
		readonly overflow?: "discard";
		readonly runtime: RuntimeSchema.Type;
	}
	export interface Result {
		readonly facts: readonly EngineFact[];
		readonly runtime: RuntimeSchema.Type;
	}
}

/**
 * Settles completion or material abort after the job and consumed roots are detached.
 * A terminal exit frees its owner before output unless a selected Stack/Restore still owns that exact form.
 * Abort supplies no successful line outcome.
 * Outcome conditions read the caller-provided input snapshot, never this partial draft.
 */
export const settleJobRuntimeFx = Effect.fn("settleJobRuntimeFx")(function* (
	context: settleJobRuntimeFx.Props,
) {
	if (!context.runtime.items.some((item) => item.id === context.owner.id))
		return {
			runtime: context.runtime,
			facts: [],
		} satisfies settleJobRuntimeFx.Result;
	const removeOwner =
		context.ownerExit !== undefined || context.owner.location.scope === "terminal";
	const origin = (yield* readItemPhysicalContextFx({
		item: context.owner,
		runtime: context.ownershipRuntime,
	})).origin;
	const overflow = context.ownerExit?.overflow ?? context.overflow;
	let draft = context.runtime;
	let removalEvents: readonly GameEventSchema.Type[] = [];
	let lineEffects: readonly EngineFact.AppliedOutcome[] = [];
	let lineDiscarded: readonly planBestEffortDropPlacementFx.Discarded[] = [];

	const lineOutcome =
		context.lineOutcome === undefined
			? emptyOutcome
			: yield* resolveOutcomeTableFx({
					ownerItemId: context.owner.id,
					lineUid: context.job.lineUid,
					origin,
					outcome: context.lineOutcome,
				});
	const retainForTransform =
		removeOwner &&
		hasOwnerStackOutcomeFn({
			ownerItemId: context.owner.id,
			roll: lineOutcome.roll,
		});

	if (removeOwner && !retainForTransform) {
		const withoutOwnerQueue = {
			...draft,
			jobQueue: draft.jobQueue.filter((request) => request.ownerItemId !== context.owner.id),
		};
		const removed = yield* removeRuntimeItemIdentityFx({
			ownershipRuntime: context.ownershipRuntime,
			item: context.owner,
			runtime: withoutOwnerQueue,
		});
		draft = removed.runtime;
		removalEvents = removed.events;
	}

	if (lineOutcome.roll.length > 0) {
		const placement = yield* applyOutcomeTableFx({
			// A reset must still see Job-to-material edges after this Job was detached.
			ownershipRuntime: context.ownershipRuntime,
			outcome: lineOutcome,
			overflow,
			runtime: draft,
		});
		if (placement.type === "block") return yield* Effect.fail(placement.error);
		lineEffects = placement.effects;
		lineDiscarded = placement.discarded;
		draft = placement.runtime;
	}

	let releasedInputEvents: readonly GameEventSchema.Type[] = [];
	if (
		removeOwner &&
		!draft.items.some((item) => item.id === context.owner.id && item.location.scope === "stack")
	) {
		const releasedInputs = yield* releaseOwnerInputsFx({
			owner: context.owner,
			origin,
			overflow,
			runtime: draft,
		});
		releasedInputEvents = releasedInputs.events;
		draft = releasedInputs.runtime;
	}

	const releasedReservations = yield* releaseJobReservationsFx({
		ownershipRuntime: context.ownershipRuntime,
		origin,
		originItemId: context.owner.id,
		reservations: context.reservations,
		overflow,
		runtime: draft,
	});
	const finalRuntime = releasedReservations.runtime;
	const replacementItemIds = lineEffects.flatMap((effect) => {
		if (effect.type === "item") return effect.placement.spawn.map((spawned) => spawned.id);
		if (
			(effect.type === "stack" || effect.type === "restore") &&
			effect.activatedItemId !== undefined
		)
			return [
				effect.activatedItemId,
			];
		return [];
	});
	const facts: EngineFact[] = [
		...removalEvents,
		...(context.ownerExit !== undefined
			? [
					{
						type: "lifecycle:settled",
						cause: context.ownerExit?.cause ?? "expired",
						itemId: context.owner.id,
						itemUid: context.owner.item.uid,
						location: origin,
						visible: true,
						replacementItemIds,
					} satisfies EngineFact,
				]
			: []),
		...(lineEffects.length > 0
			? [
					{
						type: "outcome:applied",
						originItemId: context.owner.id,
						effects: lineEffects,
					} satisfies EngineFact,
				]
			: []),
		...lineDiscarded.map(
			(loss): GameEventSchema.Type => ({
				type: GameEventEnumSchema.enum.ItemDiscarded,
				space: origin.space,
				ownerItemId: context.owner.id,
				itemUid: loss.itemUid,
				quantity: loss.quantity,
				source:
					context.ownerExit?.cause === "depleted"
						? "depletion-outcome"
						: "expiry-outcome",
				reason: loss.reason,
			}),
		),
		...releasedInputEvents,
		...releasedReservations.events,
	];

	return {
		facts,
		runtime: finalRuntime,
	} satisfies settleJobRuntimeFx.Result;
});
