import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";

import { commitInteractionDropFx } from "~/item-interaction/fx/commitInteractionDropFx";
import { commitMoveDropFx } from "~/item-interaction/fx/commitMoveDropFx";
import { commitSwapDropFx } from "~/item-interaction/fx/commitSwapDropFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";

/**
 * Resolves one requested item drop through the authoritative runtime command path.
 *
 * Preflight chooses semantic intent for feedback and dispatch only. Every commit
 * leaf rechecks identities, revisions, locations, and capacity against the latest
 * serialized runtime, then normalizes an expected race into Reject/Ignored instead
 * of letting renderer-observed state decide the gameplay outcome.
 */
export const dropItemFx = Effect.fn("dropItemFx")(function* ({
	sourceItemId,
	sourceRevision,
	sourceLocation,
	target,
	movementHoldId,
}: DropItemCommand) {
	const preflight = yield* readDropItemPreviewFx({
		sourceItemId,
		sourceRevision,
		sourceLocation,
		target,
	});
	if (preflight.kind === DropItemResultKind.Reject) {
		return {
			kind: DropItemResultKind.Reject,
			reason: preflight.reason,
			itemId: sourceItemId,
			...(isMatching(
				{
					kind: "slot",
					occupant: P.nonNullable,
				},
				target,
			)
				? {
						targetItemId: target.occupant.itemId,
					}
				: {}),
		} satisfies DropItemResult;
	}
	if (preflight.kind === DropItemResultKind.Ignored) {
		return {
			kind: DropItemResultKind.Ignored,
			reason: preflight.reason,
			itemId: sourceItemId,
			location: sourceLocation,
		} satisfies DropItemResult;
	}
	if (target.kind === "unsupported") {
		return yield* Effect.die(
			new Error(`Unsupported drop target unexpectedly resolved as "${preflight.kind}".`),
		);
	}

	if (target.occupant === null) {
		if (preflight.kind !== DropItemResultKind.Move) {
			return yield* Effect.die(
				new Error(`Empty-slot drop preview unexpectedly resolved as "${preflight.kind}".`),
			);
		}
		return yield* commitMoveDropFx({
			movementHoldId,
			sourceItemId,
			sourceRevision,
			sourceLocation,
			targetLocation: target.location,
		});
	}

	const targetItemId = target.occupant.itemId;
	const targetRevision = target.occupant.revision;
	const targetLocation = target.location;
	return yield* match(preflight)
		.with(
			{
				kind: DropItemResultKind.Interaction,
			},
			() =>
				commitInteractionDropFx({
					movementHoldId,
					sourceItemId,
					sourceRevision,
					targetItemId,
					targetRevision,
				}),
		)
		.with(
			{
				kind: DropItemResultKind.Swap,
			},
			() =>
				commitSwapDropFx({
					movementHoldId,
					sourceItemId,
					sourceRevision,
					sourceLocation,
					targetItemId,
					targetRevision,
					targetLocation,
				}),
		)
		.with(
			{
				kind: DropItemResultKind.Move,
			},
			() => Effect.die(new Error("Occupied-slot drop cannot resolve as move.")),
		)
		.exhaustive();
});
