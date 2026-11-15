import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import {
	createInteractionTestConfig,
	InteractionTestUids as U,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

export { tableFn };
export const locationFn = (
	runtime: RuntimeSchema.Type,
	x: number,
	spaceUid: number = U.remote,
): BoardLocationSchema.Type => {
	const space = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid,
	});
	if (space === undefined) throw new Error("Expected the initialized positioned-output room");
	return {
		space,
		position: {
			x,
			y: 0,
		},
	};
};
export const dropFn = (quantity = 1) =>
	({
		subject: "item" as const,
		type: "item",
		itemUid: U.source,
		quantity: {
			min: quantity,
			max: quantity,
		},
		placement: "drop",
		target: {
			type: "position",
			spaceUid: U.remote,
			x: 1,
			y: 0,
		},
	}) satisfies ItemOutcomeSchema.Type;
export const untargetedDropFn = (quantity = 1, spaceUid: number = U.remote) => {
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
			uid: 501,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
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
						itemUid: U.result,
					},
				],
			},
		},
	});
export const spawnFx = (itemUid: number, x: number, spaceUid: number = U.remote) =>
	spawnItemFx({
		itemUid,
		spaceUid,
		position: {
			x,
			y: 0,
		},
	});
export const applyFx = (
	ownerItemId: RuntimeIdSchema.Type,
	outcomes: readonly OutcomeSchema.Type[] = [
		dropFn(),
	],
) =>
	Effect.gen(function* () {
		const config = yield* GameConfigFx;
		return yield* modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				const owner = runtime.items.find((item) => item.id === ownerItemId);
				if (owner === undefined) throw new Error("Missing positioned-output actor");
				const definitions = config.itemById.get(owner.item.uid);
				if (definitions === undefined)
					throw new Error("Missing positioned-output definitions");
				const resolved = yield* resolveOutcomeTableFx({
					definitions,
					ownerItemId,
					subject: owner,
					origin: owner.location,
					outcome: tableFn(outcomes),
				});
				const applied = yield* applyOutcomeTableFx({
					outcome: resolved,
					runtime,
				});
				if (applied.type === "block") return yield* applied.error;
				return [
					applied.runtime,
					applied.runtime,
					[
						{
							type: "outcome:applied" as const,
							originItemId: ownerItemId,
							effects: applied.effects,
						},
					],
				] as const;
			}),
		);
	});
