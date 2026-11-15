import { Effect } from "effect";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
export const AllowanceTestUids = {
	contact: 601,
	wander: 801,
} as const;
export const move = {
	type: "move",
} satisfies OutcomeSchema.Type;
export const moves = Array.from(
	{
		length: 130,
	},
	() => move,
);
const tail = {
	type: "space",
	space: {
		type: "space",
		spaceUid: U.room7,
	},
} satisfies OutcomeSchema.Type;
export const createMoveConfig = () => {
	const base = createInteractionTestConfig({
		board: {
			width: 2,
			height: 1,
		},
		rule: {
			uid: AllowanceTestUids.contact,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
		},
	});
	base.items[U.source].production = {
		lines: [
			ProductionLineSchema.parse({
				uid: AllowanceTestUids.wander,
				title: "Wander",
				runtimeMs: 100,
				input: [],
				outcome: tableFn([
					...moves,
					tail,
				]),
			}),
		],
	};
	return base;
};
export const setupFx = Effect.gen(function* () {
	const source = yield* spawnItemFx({
		itemUid: U.source,
		spaceUid: U.home,
		position: {
			x: 0,
			y: 0,
		},
	});
	const target = yield* spawnItemFx({
		itemUid: U.target,
		spaceUid: U.home,
		position: {
			x: 1,
			y: 0,
		},
	});
	return {
		source,
		target,
	};
});
export const applyFx = (
	ownerItemId: number,
	outcomes: OutcomeSchema.Type[] = [
		...moves,
		tail,
	],
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const owner = yield* readRuntimeItemByIdFx({
				runtime,
				itemId: ownerItemId,
			});
			const config = yield* GameConfigFx;
			const definitions = config.itemById.get(owner.item.uid);
			if (definitions === undefined)
				return yield* Effect.die(new Error("Expected immutable Move definition."));
			const resolved = yield* resolveOutcomeTableFx({
				definitions,
				ownerItemId: owner.id,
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
						originItemId: owner.id,
						effects: applied.effects,
					},
				],
			] as const;
		}),
	);
