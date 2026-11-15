import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const Uids = {
	phase: 901,
} as const;
const Ids = {
	space: 1,
	owner: 1001,
	stale: 1002,
	usable: 1003,
	ownerRevision: 3001,
	staleRevision: 3002,
	usableRevision: 3003,
} as const;

it("consumes Board material with saved interval receipts without replaying its Outcomes", () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[JobTestUids.forge]: {
				...base.items[JobTestUids.forge],
				production: {
					...base.items[JobTestUids.forge].production!,
					lines: [
						{
							...base.items[JobTestUids.forge].production!.lines[0],
							runWhile: undefined,
							runtimeMs: 200,
							input: [
								{
									type: "materials",
									quantity: 2,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: JobTestUids.water,
										},
									},
								},
							],
						},
					],
				},
			},
			[JobTestUids.water]: {
				...base.items[JobTestUids.water],
				interval: [
					{
						uid: Uids.phase,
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
	const space = Ids.space;
	const state = StateSchema.parse({
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: space,
		spaces: [
			{
				id: space,
				ownerId: 0,
				creatingDef: JobTestUids.home,
				activeDef: JobTestUids.home,
			},
		],
		jobs: [],
		items: [
			{
				id: Ids.owner,
				revision: Ids.ownerRevision,
				itemUid: JobTestUids.forge,
				location: {
					space,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
			...[
				{
					id: Ids.stale,
					revision: Ids.staleRevision,
					remainingMs: 5000,
				},
				{
					id: Ids.usable,
					revision: Ids.usableRevision,
					remainingMs: 10000,
				},
			].map(({ id, revision, remainingMs }, index) => ({
				id,
				revision,
				itemUid: JobTestUids.water,
				schedule: {
					[Uids.phase]: {
						remainingMs,
					},
				},
				location: {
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
				ownerItemId: Ids.owner,
				productionUid: JobTestUids.line,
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
			yield* startProductionLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.items.map(({ id }) => id)).toEqual([
				Ids.owner,
			]);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			expect((yield* readRuntimeFx()).jobs).toEqual([]);
			expect((yield* readRuntimeFx()).items).toEqual(started.items);
		}).pipe(
			useGameFx({
				config,
				checkpoint: {
					sequence: 0,
					identityCursor: Ids.usableRevision,
					random: [
						1,
						2,
						3,
						4,
					],
					state,
				},
			}),
		),
	);
});
