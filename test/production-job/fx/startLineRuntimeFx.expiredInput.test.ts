import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

it("consumes Board material with saved interval receipts without replaying its Outcomes", () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				production: {
					...base.items.forge.production!,
					lines: [
						{
							...base.items.forge.production!.lines[0],
							available: undefined,
							runtimeMs: 200,
							input: [
								{
									type: "materials",
									quantity: 2,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "water",
										},
									},
								},
							],
						},
					],
				},
			},
			water: {
				...base.items.water,
				interval: [
					{
						uid: "phase",
						type: "sequence",
						intervalMs: 10000,
						outcome: [
							{
								type: "remove",
							},
						],
					},
				],
			},
		},
	});
	const space = readSpaceInstanceIdFn({
		spaceUid: "home",
	});
	const state = StateSchema.parse({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: space,
		spaceUidByInstance: {
			[space]: "home",
		},
		jobs: [],
		jobQueue: [],
		items: [
			{
				id: "owner",
				itemUid: "forge",
				location: {
					scope: "board",
					space,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
			...[
				[
					"stale",
					5000,
				],
				[
					"usable",
					10000,
				],
			].map(([id, remainingMs], index) => ({
				id,
				itemUid: "water",
				schedule: {
					phase: {
						remainingMs,
						pulseSequence: 1,
					},
				},
				location: {
					scope: "board",
					space,
					position: {
						x: index + 1,
						y: 0,
					},
				},
			})),
		],
	});
	Effect.runSync(
		Effect.gen(function* () {
			const target = {
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			};
			const before = yield* readRuntimeFx();
			const resolution = yield* resolveLineStartFx({
				...target,
				runtime: before,
			});
			expect(resolution.ready).toBe(true);
			expect(resolution.run.input[0].resolution).toMatchObject({
				availableQuantity: 2,
				missingQuantity: 0,
			});
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.items.map(({ id }) => id)).toEqual([
				"owner",
			]);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			expect((yield* readRuntimeFx()).jobs).toEqual([]);
			expect((yield* readRuntimeFx()).items).toEqual(started.items);
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
});
