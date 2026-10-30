import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyMoveOutcomeFx } from "~/outcome/fx/applyMoveOutcomeFx";
import { holdItemMovementFx } from "~/item-interaction/fx/holdItemMovementFx";
import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";

export const locationFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
export const moveFx = (itemId: string) =>
	modifyRuntimeFx((runtime) =>
		applyMoveOutcomeFx({
			runtime,
			outcome: {
				type: "move",
				ownerItemId: itemId,
				distance: "close",
			},
		}).pipe(
			Effect.map(
				(result) =>
					[
						undefined,
						result.runtime,
						result.facts,
					] as const,
			),
		),
	);
export const configFn = () =>
	createMergeTestConfig({
		board: {
			width: 4,
			height: 1,
		},
		rule: {
			target: {
				type: "item",
				itemUid: "target",
			},
			action: "consume",
			effect: "replace",
			result: "result",
		},
	});

export const acquireFx = (itemId: string, x: number) =>
	holdItemMovementFx({
		itemId,
		location: locationFn(x),
	}).pipe(
		Effect.map((hold) => {
			if (hold === null) throw new Error("Expected an admitted hold.");
			return hold;
		}),
	);
