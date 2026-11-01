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
		lines: [
			{
				uid: "merge-line:64cfe5d0e36554fe9044258f:target",
				title: "target Merge",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: [
					{
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "replace",
										itemUid: "result",
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
			{
				uid: "merge-line:64cfe5d0e36554fe9044258f:dragged",
				title: "dragged Merge",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: [
					{
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "remove",
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
		],
		board: {
			width: 4,
			height: 1,
		},
		rule: {
			uid: "merge:64cfe5d0e36554fe9044258f",
			on: "dragged" as const,
			first: "dragged",
			target: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: "merge-line:64cfe5d0e36554fe9044258f:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "merge-line:64cfe5d0e36554fe9044258f:target",
					weight: 1,
				},
			],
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
