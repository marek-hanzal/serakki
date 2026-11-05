import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";

const ownerItemId = "runtime:forge";
const lineUid = "line:forge:run";

const createConfig = () => {
	const base = createJobTestConfig(2);
	const forge = base.items.forge;

	const localLogic = {
		conditions: [
			...timeConditions.conditions,
			{
				uid: "condition:fixture:MultiSpaceOwnershipGraph:0:enable",
				title: "enable gate",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "ruleset:fixture:MultiSpaceOwnershipGraph:0:enable",
					title: "enable gate",
					children: [
						{
							type: "range",
							min: 1,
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
					not: false,
				},
			},
		],
	} satisfies Pick<ItemSchema.Type, "conditions">;

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...timeConditions,
				...base.items.tool,
				uid: "permit",
				title: "Permit",
				description: "Dependency left behind in the original space.",

				...localLogic,
			},
			ingot: {
				...timeConditions,
				...base.items.tool,
				uid: "ingot",
				title: "Ingot",
				description: "Completion outcome.",

				...localLogic,
			},
			blocker: {
				...timeConditions,
				...base.items.tool,
				uid: "blocker",
				title: "Blocker",
				description: "Fills destination capacity.",

				...localLogic,
			},
			forge: {
				...timeConditions,
				...forge,
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						available: "condition:fixture:MultiSpaceOwnershipGraph:0:enable",
						line: {
							...production.line,
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										roll: [
											{
												chance: 1,
												outcome: [
													{
														subject: "item" as const,
														type: "item" as const,
														itemUid: "ingot",
														quantity: {
															min: 1,
															max: 1,
														},
														placement: "drop",
													},
												],
											},
										],
									},
								],
							},
						},
					})),
				},

				...localLogic,
			},
		},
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
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: lineUid,
		}),
	});
	yield* advanceRuntimeElapsedFx({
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
				yield* advanceRuntimeElapsedFx({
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
				yield* advanceRuntimeElapsedFx({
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
