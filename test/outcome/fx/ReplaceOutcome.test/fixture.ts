import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { configFn, locationFn, order, OrderTestUids as O } from "../OrderOutcome.test/fixture";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

export const replacement = {
	type: "replace",
	itemUid: U.forge,
} as const;
export const selfOrder = {
	...order,
	target: {
		type: "self",
	},
} as const;
export const config = configFn(true);
export const applyFx = (
	ownerItemId: RuntimeIdSchema.Type,
	rolls: readonly (readonly OutcomeSchema.Type[])[],
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const definitions = (yield* GameConfigFx).itemById.get(U.forge);
			if (definitions === undefined) throw new Error("Missing Replace owner definition");
			const outcome = yield* resolveOutcomeTableFx({
				definitions,
				ownerItemId,
				origin: locationFn(runtime, 1),
				outcome: OutcomePlanSchema.parse({
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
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
				applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied" as const,
								originItemId: ownerItemId,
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
						location.space === runtime.currentSpace &&
						location.position.x === x &&
						location.position.y === y,
				)
			)
				continue;
			yield* spawnItemFx({
				itemUid: U.tool,
				spaceUid: U.home,
				position: {
					x,
					y,
				},
			});
		}
});

export const laterSelfOutcomes = [
	{
		type: "move",
	},
	{
		type: "counter",
		counterUid: O.coins,
		delta: 3,
	},
	selfOrder,
	{
		type: "space",
		space: {
			type: "inventory",
			spaceUid: U.home,
		},
	},
	{
		type: "item",
		subject: "self",
		placement: "drop",
	},
	{
		type: "item",
		subject: "item",
		itemUid: U.tool,
		quantity: {
			min: 1,
			max: 1,
		},
		placement: "drop",
		destination: {
			type: "inventory",
			owner: "self",
			spaceUid: U.home,
		},
	},
	{
		type: "remove",
	},
	{
		...replacement,
		itemUid: U.tool,
	},
] satisfies readonly OutcomeSchema.Type[];
