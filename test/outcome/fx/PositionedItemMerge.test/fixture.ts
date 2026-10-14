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
export const locationFn = (x: number, space = 1): BoardLocationSchema.Type => ({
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
		space: 1,
		position: {
			x: 1,
			y: 0,
		},
		rules: [],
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
export const spawnFx = (id: string, itemUid: string, x: number, space = 1) =>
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
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const resolved = yield* resolveOutcomeTableFx({
				ownerItemId: "owner",
				origin: locationFn(0, 0),
				outcome: tableFn(outcomes),
			});
			const [applied, next] = yield* applyOutcomeTableFx({
				outcome: resolved,
				runtime,
			});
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
