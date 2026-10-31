import { constantConditions } from "~test/condition/support/constantConditions";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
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
		type: "item",
		itemUid: "source",
		quantity: {
			min: quantity,
			max: quantity,
		},
		placement: "drop",
		spaceUid: "remote",
		position: {
			x: 1,
			y: 0,
		},
		...constantOutcomeConditions,
	}) satisfies ItemOutcomeSchema.Type;
export const replaceRule = {
	target: {
		type: "item",
		itemUid: "target",
	},
	action: "consume",
	effect: "replace",
	result: "result",
} satisfies MergeSchema.Type;
export const configFn = (
	rule:
		| MergeSchema.Type
		| readonly [
				MergeSchema.Type,
				...MergeSchema.Type[],
		  ] = replaceRule,
	width = 4,
) =>
	createMergeTestConfig({
		board: {
			width,
			height: 1,
		},
		rule,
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
						...constantConditions,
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
