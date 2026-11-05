import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyMoveOutcomeFx } from "~/outcome/fx/applyMoveOutcomeFx";
import { holdItemMovementFx } from "~/item-interaction/fx/holdItemMovementFx";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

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
		Effect.gen(function* () {
			const subject = yield* readBoardRuntimeItemByIdFx({
				itemId,
				runtime,
			});
			const moved = yield* applyMoveOutcomeFx({
				runtime,
				outcome: {
					type: "move",
					ownerItemId: itemId,
					ownerItemUid: subject.item.uid,
				},
			});
			return [
				undefined,
				moved.runtime,
				moved.facts,
			] as const;
		}),
	);
export const configFn = () =>
	createInteractionTestConfig({
		lines: [
			{
				uid: "interaction-line:64cfe5d0e36554fe9044258f:target",
				title: "target Apply/Receive",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									chance: 1,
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
			},
			{
				uid: "interaction-line:64cfe5d0e36554fe9044258f:dragged",
				title: "dragged Apply/Receive",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									chance: 1,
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
			},
		],
		board: {
			width: 4,
			height: 1,
		},
		rule: {
			uid: "interaction:64cfe5d0e36554fe9044258f",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: "interaction-line:64cfe5d0e36554fe9044258f:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "interaction-line:64cfe5d0e36554fe9044258f:target",
					weight: 1,
				},
			],
		},
	});

export const acquireFx = (itemId: string, x: number) =>
	Effect.gen(function* () {
		const item = yield* readBoardRuntimeItemByIdFx({
			itemId,
			runtime: yield* readRuntimeFx(),
		});
		const hold = yield* holdItemMovementFx({
			itemId,
			itemUid: item.item.uid,
			location: locationFn(x),
		});
		if (hold === null) throw new Error("Expected an admitted hold.");
		return hold;
	});
