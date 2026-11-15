import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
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
import {
	JobTestUids as U,
	createJobTestConfig,
	prepareJobLineFx,
} from "~test/production-job/support/jobTestConfig";

const M = {
	permit: 201,
	ingot: 202,
	blocker: 203,
	enabled: 5105,
} as const;

const createConfig = () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];

	const localLogicFn = (firstUid: number) =>
		({
			conditions: [
				...timeConditions({
					daytime: firstUid,
					daytimeRuleSet: firstUid + 1,
					nighttime: firstUid + 2,
					nighttimeRuleSet: firstUid + 3,
				}).conditions,
				{
					uid: firstUid + 4,
					title: "enable gate",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: firstUid + 5,
						title: "enable gate",
						children: [
							{
								type: "range",
								min: 1,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: M.permit,
									},
								},
								not: false,
							},
						],
						not: false,
					},
				},
			],
		}) satisfies Pick<ItemSchema.Type, "conditions">;

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[M.permit]: {
				...base.items[U.tool],
				uid: M.permit,
				title: "Permit",
				description: "Dependency left behind in the original space.",

				...localLogicFn(5201),
			},
			[M.ingot]: {
				...base.items[U.tool],
				uid: M.ingot,
				title: "Ingot",
				description: "Completion outcome.",

				...localLogicFn(5301),
			},
			[M.blocker]: {
				...base.items[U.tool],
				uid: M.blocker,
				title: "Blocker",
				description: "Fills destination capacity.",

				...localLogicFn(5401),
			},
			[U.forge]: {
				...forge,
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						runWhile: M.enabled,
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
													itemUid: M.ingot,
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
						uid: production.uid,
					})),
				},

				...localLogicFn(5101),
			},
		},
	});
};

// Hydrated ownership can live on any Board; relocation is fixture setup, not a portal behavior.
const moveOwnerToSpaceFx = Effect.fn("moveOwnerToSpaceFx")(function* (ownerItemId: number) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const remote = yield* resolveSpaceInstanceFx({
				runtime,
				spaceUid: U.remote,
			});
			if (remote === undefined) throw new Error("Expected destination Space.");
			return [
				remote.space,
				{
					...remote.runtime,
					currentSpace: remote.space,
					items: remote.runtime.items.map((item) =>
						item.id === ownerItemId
							? {
									...item,
									location: {
										space: remote.space,
										position: {
											x: 0,
											y: 0,
										},
									},
								}
							: item,
					),
				},
			] as const;
		}),
	);
});

const prepareTravelFx = Effect.fn("prepareTravelFx")(function* () {
	const owner = yield* prepareJobLineFx();
	yield* spawnItemFx({
		itemUid: M.permit,
		spaceUid: U.home,
		position: {
			x: 4,
			y: 0,
		},
	});
	yield* startLineFx({
		ownerItemId: owner.id,
		productionUid: U.line,
	});
	yield* advanceRuntimeElapsedFx({
		elapsedMs: 400,
	});
	yield* moveOwnerToSpaceFx(owner.id);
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

	it("resumes with a destination dependency and places output there without moving Board tools", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareTravelFx();
				yield* spawnItemFx({
					itemUid: M.permit,
					spaceUid: U.remote,
					position: {
						x: 4,
						y: 1,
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
					item.item.uid === M.ingot &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: U.remote,
							spaces: runtime.spaces,
						}),
			),
		).toBe(true);
		expect(
			runtime.items.some(
				(item) =>
					item.item.uid === U.tool &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: U.remote,
							spaces: runtime.spaces,
						}),
			),
		).toBe(false);
		expect(
			runtime.items.some(
				(item) =>
					item.item.uid === M.ingot &&
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: U.home,
							spaces: runtime.spaces,
						}),
			),
		).toBe(false);
	});
});
