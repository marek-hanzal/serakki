import { timeConditions } from "~test/condition/support/timeConditions";

import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

export { tableFn };
export const locationFn = (
	x: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "remote",
	}),
): BoardLocationSchema.Type => ({
	scope: "board",
	space,
	position: {
		x,
		y: 0,
	},
});
export const dropFn = (quantity = 1) =>
	({
		subject: "item" as const,
		type: "item",
		itemUid: "source",
		quantity: {
			min: quantity,
			max: quantity,
		},
		placement: "drop",
		target: {
			type: "position",
			spaceUid: "remote",
			x: 1,
			y: 0,
		},
	}) satisfies ItemOutcomeSchema.Type;
export const untargetedDropFn = (quantity = 1, spaceUid = "remote") => {
	const { target: _, ...spawn } = dropFn(quantity);
	return {
		...spawn,
		destination: {
			type: "space",
			spaceUid,
		},
	} satisfies ItemOutcomeSchema.Type;
};
export const configFn = (width = 4) =>
	createInteractionTestConfig({
		board: {
			width,
			height: 1,
		},
		rule: {
			uid: "replace-target",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: {
				type: "sequence",
				outcome: [
					{
						type: "remove",
					},
				],
			},
			receiver: {
				type: "sequence",
				outcome: [
					{
						type: "replace",
						itemUid: "result",
					},
				],
			},
		},
	});
export const spawnFx = (
	id: string,
	itemUid: string,
	x: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "remote",
	}),
) =>
	spawnItemFx({
		id,
		itemUid,
		location: locationFn(x, space),
	});
export const applyFx = (
	outcomes: readonly OutcomeSchema.Type[] = [
		dropFn(),
	],
) =>
	Effect.gen(function* () {
		const current = yield* readRuntimeFx();
		if (!Object.hasOwn(current.spaceUidByInstance, current.currentSpace)) yield* startFx();
		return yield* modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				const resolved = yield* resolveOutcomeTableFx({
					definitions: {
						uid: "owner",
						...timeConditions,
					},
					ownerItemId: "owner",
					origin: locationFn(
						0,
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
					),
					outcome: tableFn(outcomes),
				});
				const applied = yield* applyOutcomeTableFx({
					outcome: resolved,
					runtime,
				});
				if (applied.type === "block") return yield* applied.error;
				const next = applied.runtime;
				return [
					next,
					next,
					[
						{
							type: "outcome:applied" as const,
							originItemId: "owner",
							effects: applied.effects,
						},
					],
				] as const;
			}),
		);
	});
