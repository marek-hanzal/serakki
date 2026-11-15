import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { Effect } from "effect";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { holdItemFx } from "~/item-interaction/fx/holdItemFx";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";

export const HoldTestUids = {
	interaction: 501,
	charge: 502,
	pulse: 503,
	work: 504,
	presence: 505,
	both: 506,
	consume: 507,
} as const;
export const locationFn = (x: number, space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
export const moveFx = (itemId: RuntimeIdSchema.Type) =>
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
			uid: HoldTestUids.interaction,
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: U.target,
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
										itemUid: U.result,
									},
								],
							},
						],
					},
				],
			},
		},
	});

export const acquireFx = (itemId: RuntimeIdSchema.Type, x: number) =>
	Effect.gen(function* () {
		const item = yield* readRuntimeItemByIdFx({
			itemId,
			runtime: yield* readRuntimeFx(),
		});
		const hold = yield* holdItemFx({
			itemId,
			itemUid: item.item.uid,
			location: locationFn(x, item.location.space),
		});
		if (hold === null) throw new Error("Expected an admitted hold.");
		return hold;
	});
