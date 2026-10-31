import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

it("commits a production template reset without resurrecting captured reserved material", () => {
	const config = createJobTestConfig();
	config.spaces = [
		...config.spaces,
		{
			atmosphereUid: "atmosphere:default",
			uid: "empty",
			mask: [],
			title: "Empty",
			width: 2,
			height: 2,
			board: [],
		},
	];
	config.items.forge!.lines[0]!.outcome = [
		{
			weight: 1,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "space-reset",
							spaceUid: "empty",
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			expect(
				(yield* readRuntimeFx()).items.some((item) => item.location.scope === "reserved"),
			).toBe(true);
			yield* runTickRuntimeByFx({
				elapsedMs: 5000,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.items).toEqual([]);
			expect(runtime.jobs).toEqual([]);
			expect(runtime.jobQueue).toEqual([]);
			expect(runtime.spaceUidByInstance).toEqual({
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "empty",
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("does not publish a line spawn erased by the owner's depletion Space", () => {
	const config = createJobTestConfig();
	config.spaces = [
		...config.spaces,
		{
			atmosphereUid: "atmosphere:default",
			uid: "empty",
			mask: [],
			title: "Empty",
			width: 5,
			height: 2,
			board: [],
		},
	];
	config.items.forge!.lines[0]!.outcome = [
		{
			weight: 1,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid: "water",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	];
	config.items.forge!.units = {
		amount: 1,
		lines: [
			{
				lineUid: "line:forge:termination:0",
				weight: 1,
			},
		],
	};
	config.items.forge!.lines.push({
		...constantLineConditions,
		...config.items.forge!.lines[0]!,
		uid: "line:forge:termination:0",
		title: "Termination",
		input: [],
		outcome: [
			{
				weight: 1,
				...constantOutcomeConditions,
				roll: [
					{
						type: "guaranteed",
						outcome: [
							{
								type: "space-reset",
								spaceUid: "empty",
								...constantOutcomeConditions,
							},
						],
					},
				],
			},
		],
	});
	const materialInput = config.items.forge!.lines[0]!.input[0]!;
	if (materialInput.type !== "materials") throw new Error("Expected material input fixture.");
	materialInput.units = {
		from: "self",
		cost: 1,
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 5000,
			});
			return {
				runtime: yield* readRuntimeFx(),
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.items).toEqual([]);
	expect(result.transition.events.some((event) => event.type === "item:spawned")).toBe(false);
	expect(result.transition.events.some((event) => event.type === "space:reset")).toBe(true);
});

it("keeps normal and Unit reaction output while empty Lifetime and Units pools leave their owners alive", () => {
	const config = createJobTestConfig();
	config.items.short = {
		...config.items.water!,
		uid: "short",
		lifetime: {
			durationMs: 100,
			lines: [],
		},
	};
	config.items.forge!.lines[0]!.outcome = [
		{
			weight: 1,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid: "water",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	];
	config.items.forge!.units = {
		amount: 1,
		lines: [
			{
				lineUid: "line:forge:termination:1",
				weight: 1,
			},
		],
	};
	config.items.forge!.lines.push({
		...constantLineConditions,
		...config.items.forge!.lines[0]!,
		uid: "line:forge:termination:1",
		title: "Termination",
		input: [],
		outcome: [
			{
				weight: 1,
				...constantOutcomeConditions,
				roll: [
					{
						type: "guaranteed",
						outcome: [
							{
								type: "item",
								itemUid: "short",
								quantity: {
									min: 1,
									max: 1,
								},
								placement: "drop",
								...constantOutcomeConditions,
							},
						],
					},
				],
			},
		],
	});
	const materialInput = config.items.forge!.lines[0]!.input[0]!;
	if (materialInput.type !== "materials") throw new Error("Expected material input fixture.");
	materialInput.units = {
		from: "self",
		cost: 1,
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 1200,
			});
			return {
				runtime: yield* readRuntimeFx(),
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: GameConfigSchema.parse(config),
			}),
		),
	);
	expect(
		result.runtime.items.some(
			(item) => item.item.uid === "water" && item.location.scope === "board",
		),
	).toBe(true);
	expect(
		result.runtime.items.find((item) => item.item.uid === "short")?.schedule
			?.remainingDurationMs,
	).toBe(0);
	expect(result.runtime.items.find((item) => item.id === "runtime:forge")?.remainingUnits).toBe(
		0,
	);
	expect(result.transition.events).toContainEqual(
		expect.objectContaining({
			type: "item:expired",
			itemUid: "short",
		}),
	);
	expect(result.transition.events.some((event) => event.type === "item:disappeared")).toBe(false);
	expect(result.transition.events.filter((event) => event.type === "item:spawned")).toHaveLength(
		2,
	);
});
