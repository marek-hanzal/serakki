import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/line-execution/support/jobTestConfig";

const ownerItemId = "runtime:forge";
const lineUid = "line:forge:run";

const createConfig = () => {
	const base = createJobTestConfig(2);
	const forge = base.items.forge;

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...base.items.tool,
				uid: "permit",
				title: "Permit",
				description: "Dependency left behind in the original space.",
			},
			ingot: {
				...base.items.tool,
				uid: "ingot",
				title: "Ingot",
				description: "Completion outcome.",
			},
			blocker: {
				...base.items.tool,
				uid: "blocker",
				title: "Blocker",
				description: "Fills destination capacity.",
			},
			forge: {
				...forge,
				lines: forge.lines.map((line) => ({
					...line,
					enable: "condition:fixture:MultiSpaceOwnershipGraph:0:enable",
					outcome: [
						{
							...constantOutcomeConditions,
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "item" as const,
											itemUid: "ingot",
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
				})),
			},
		},
		ruleSets: [
			...base.ruleSets,
			{
				uid: "ruleset:fixture:MultiSpaceOwnershipGraph:0:enable",
				title: "enable gate",
				rules: [
					{
						type: "exists",
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: "permit",
							},
						},
						not: false,
					},
				],
			},
		],
		conditions: [
			...base.conditions,
			{
				uid: "condition:fixture:MultiSpaceOwnershipGraph:0:enable",
				title: "enable gate",
				ruleSets: [
					{
						ruleSetUid: "ruleset:fixture:MultiSpaceOwnershipGraph:0:enable",
						not: false,
					},
				],
			},
		],
	});
};

// Hydrated ownership can live on any Board; relocation is fixture setup, not a portal behavior.
const moveOwnerToSpaceFx = Effect.fn("moveOwnerToSpaceFx")(function* (space: string) {
	yield* modifyRuntimeFx((runtime) =>
		Effect.succeed([
			undefined,
			{
				...runtime,
				spaceUidByInstance: {
					...runtime.spaceUidByInstance,
					[space]: "remote",
				},
				currentSpace: space,
				items: runtime.items.map((item) =>
					item.id === ownerItemId
						? {
								...item,
								location: {
									scope: "board" as const,
									space,
									position: {
										x: 0,
										y: 0,
									},
								},
							}
						: item,
				),
			},
		] as const),
	);
});

const prepareTravelFx = Effect.fn("prepareTravelFx")(function* () {
	yield* prepareJobLineFx();
	yield* spawnItemFx({
		id: "runtime:permit",
		itemUid: "permit",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 4,
				y: 1,
			},
		},
	});
	yield* startLineFx({
		ownerItemId,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: lineUid,
		}),
	});
	yield* runTickRuntimeByFx({
		elapsedMs: 400,
	});
	yield* moveOwnerToSpaceFx(
		readSpaceInstanceIdFn({
			spaceUid: "remote",
		}),
	);
});

describe("multi-space owner ownership graph", () => {
	it("pauses after travel when a local dependency remains in the original space", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareTravelFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 600,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config: createConfig(),
				}),
			),
		);

		expect(result.jobs).toEqual([
			expect.objectContaining({
				remainingMs: 600,
			}),
		]);
	});

	it("resumes with a destination dependency and materializes outcomes plus reservations there", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareTravelFx();
				yield* spawnItemFx({
					id: "runtime:destination-permit",
					itemUid: "permit",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
						position: {
							x: 4,
							y: 1,
						},
					},
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 600,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config: createConfig(),
				}),
			),
		);

		expect(runtime.jobs).toEqual([]);
		expect(
			runtime.items.some(
				(item) =>
					item.item.uid === "ingot" &&
					item.location.scope === "board" &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
			),
		).toBe(true);
		expect(
			runtime.items.some(
				(item) =>
					item.item.uid === "tool" &&
					item.location.scope === "board" &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
			),
		).toBe(true);
		expect(
			runtime.items.some(
				(item) =>
					item.item.uid === "ingot" &&
					item.location.scope === "board" &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
			),
		).toBe(false);
	});
});
