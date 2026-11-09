import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { holdItemFx } from "~/item-interaction/fx/holdItemFx";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

export const locationFn = (x: number) => ({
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
			const subject = yield* readRuntimeItemByIdFx({
				itemId,
				runtime,
			});
			const applied = yield* applyOutcomeTableFx({
				runtime,
				outcome: {
					origin: subject.location,
					placementOrigin: subject.location,
					outcome: [
						{
							type: "move",
							ownerItemId: subject.id,
							ownerItemUid: subject.item.uid,
						},
					],
				},
			});
			if (applied.type === "block") return yield* Effect.fail(applied.error);
			return [
				undefined,
				applied.runtime,
				applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied" as const,
								originItemId: subject.id,
								effects: applied.effects,
							},
						],
			] as const;
		}),
	);
export const configFn = () =>
	createInteractionTestConfig({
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
			dragged: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "remove",
									},
								],
							},
						],
					},
				],
			},
			receiver: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "replace",
										itemUid: "result",
									},
								],
							},
						],
					},
				],
			},
		},
	});

export const acquireFx = (itemId: string, x: number) =>
	Effect.gen(function* () {
		const item = yield* readRuntimeItemByIdFx({
			itemId,
			runtime: yield* readRuntimeFx(),
		});
		const hold = yield* holdItemFx({
			itemId,
			itemUid: item.item.uid,
			location: locationFn(x),
		});
		if (hold === null) throw new Error("Expected an admitted hold.");
		return hold;
	});
