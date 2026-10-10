import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";
import {
	lineRunRuntime,
	lineRunTestConfig,
} from "~test/production-line/support/lineRunTestRuntime";

it("keeps raw material availability separate from allocation and refreshes claims without an owner revision change", () => {
	const material = {
		type: "materials",
		query: {
			distance: "far",
			selector: {
				type: "item",
				itemUid: "water",
			},
		},
		quantity: {
			min: 1,
			max: 1,
		},
	} as const;
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...lineRunTestConfig,
			items: {
				...lineRunTestConfig.items,
				workshop: {
					...lineRunTestConfig.items.workshop,
					lines: [
						{
							...lineRunTestConfig.items.workshop.lines[0],
							enable: true,
							show: true,
							rules: [],
							input: [
								material,
								material,
							],
						},
					],
				},
				water: {
					...lineRunTestConfig.items.water,
					lifetime: {
						durationMs: 10000,
					},
				},
			},
		}),
	);
	const definition = config.itemById.get("workshop");
	const water = config.itemById.get("water");
	if (definition === undefined || water === undefined) throw new Error("Missing fixture item.");
	const line = definition.lines[0];
	const owner: RuntimeItemSchema.Type = {
		id: "owner",
		revision: "unchanged-owner-revision",
		item: definition,
		location: {
			scope: "board",
			space: 0,
			position: {
				x: 0,
				y: 0,
			},
		},
	};
	const source: RuntimeItemSchema.Type = {
		id: "source",
		revision: "source:1",
		item: water,
		schedule: {
			remainingDurationMs: 5000,
		},
		location: {
			scope: "board",
			space: 0,
			position: {
				x: 1,
				y: 0,
			},
		},
	};
	const incoming: RuntimeItemSchema.Type = {
		...source,
		id: "expired-incoming",
		schedule: {
			remainingDurationMs: 0,
		},
		location: {
			scope: "delivery",
			phase: "outbound",
			generation: 0,
			remainingDurationMs: 100,
			origin: {
				scope: "board",
				space: 0,
				position: {
					x: 2,
					y: 0,
				},
			},
			target: {
				kind: "line-input",
				ownerItemId: owner.id,
				lineUid: line.uid,
				inputIndex: 0,
			},
		},
	};
	const readFn = (items: RuntimeItemSchema.Type[]) => {
		const runtime = RuntimeSchema.parse({
			...lineRunRuntime({
				water: 0,
			}),
			items,
		});
		const before = structuredClone(runtime);
		const inputs = Effect.runSync(
			Effect.gen(function* () {
				expect(
					(yield* checkRuntimeFx({
						runtime,
					})).issues,
				).toEqual([]);
				return yield* readItemLineInputsFx({
					ownerItemId: owner.id,
					line,
					runtime,
				});
			}).pipe(Effect.provideService(GameConfigFx, config)),
		);
		expect(runtime).toEqual(before);
		return inputs.map(({ available, availableQuantity, canAutofill }) => ({
			available,
			availableQuantity,
			canAutofill,
		}));
	};
	expect(
		readFn([
			owner,
			source,
		]),
	).toEqual([
		{
			available: true,
			availableQuantity: 1,
			canAutofill: true,
		},
		{
			available: false,
			availableQuantity: 1,
			canAutofill: true,
		},
	]);
	expect(
		readFn([
			owner,
			source,
			incoming,
		]),
	).toEqual([
		{
			available: true,
			availableQuantity: 2,
			canAutofill: false,
		},
		{
			available: true,
			availableQuantity: 1,
			canAutofill: true,
		},
	]);
	expect(
		readFn([
			owner,
		]),
	).toEqual([
		{
			available: false,
			availableQuantity: 0,
			canAutofill: false,
		},
		{
			available: false,
			availableQuantity: 0,
			canAutofill: false,
		},
	]);
});
