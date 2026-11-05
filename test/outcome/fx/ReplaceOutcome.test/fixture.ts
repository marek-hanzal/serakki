import { Effect } from "effect";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { configFn, locationFn, order } from "../OrderOutcome.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

export const replacement = {
	type: "replace",
	itemUid: "forge",
	...constantOutcomeConditions,
} as const;
export const selfOrder = {
	...order,
	target: {
		type: "self",
	},
} as const;
export const config = configFn(true);
export const applyFx = (rolls: readonly (readonly OutcomeSchema.Type[])[]) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const outcome = yield* resolveOutcomeTableFx({
				definitions: config.items.forge,
				ownerItemId: "near",
				origin: locationFn(1),
				outcome: OutcomeTableSchema.parse({
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							...constantOutcomeConditions,
							roll: rolls.map((outcome) => ({
								chance: 1,
								outcome,
							})),
						},
					],
				}),
			});
			const applied = yield* applyOutcomeTableFx({
				outcome,
				runtime,
			});
			if (applied.type === "block") return yield* applied.error;
			return [
				applied,
				applied.runtime,
				[
					{
						type: "outcome:applied" as const,
						originItemId: "near",
						effects: applied.effects,
					},
				],
			] as const;
		}),
	);

export const fillBoardFx = Effect.fn(function* () {
	const runtime = yield* readRuntimeFx();
	for (let y = 0; y < 2; y += 1)
		for (let x = 0; x < 5; x += 1) {
			if (
				runtime.items.some(
					({ location }) =>
						location.scope === "board" &&
						location.position.x === x &&
						location.position.y === y,
				)
			)
				continue;
			yield* spawnItemFx({
				id: `filler:${x}:${y}`,
				itemUid: "tool",
				location: locationFn(x, y),
			});
		}
});

export const laterSelfOutcomes = [
	{
		type: "move",
		...constantOutcomeConditions,
	},
	{
		type: "counter",
		target: {
			type: "self",
		},
		counterUid: "coins",
		operation: "add",
		amount: 3,
		...constantOutcomeConditions,
	},
	selfOrder,
	{
		type: "space",
		space: {
			type: "inventory",
			spaceUid: "home",
		},
		...constantOutcomeConditions,
	},
	{
		type: "item",
		subject: "self",
		placement: "drop",
		...constantOutcomeConditions,
	},
	{
		type: "item",
		subject: "item",
		itemUid: "tool",
		quantity: {
			min: 1,
			max: 1,
		},
		placement: "drop",
		destination: {
			type: "inventory",
			owner: "self",
			spaceUid: "home",
		},
		...constantOutcomeConditions,
	},
	{
		type: "remove",
		...constantOutcomeConditions,
	},
	{
		...replacement,
		itemUid: "tool",
	},
] satisfies readonly OutcomeSchema.Type[];
