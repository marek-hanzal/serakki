import { Effect } from "effect";
import { expect, it } from "vitest";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("replaces one Board and its Inventory tree while retaining another Space's exact work", () => {
	const config = createJobTestConfig();
	config.spaces.push({
		uid: "replacement",
		title: "Replacement",
		atmosphereUid: "atmosphere:default",
		width: 2,
		height: 1,
		mask: [],
		conditions: [],
		board: [
			{
				itemUid: "tool",
				x: 1,
				y: 0,
			},
		],
	});
	config.items.water.interval = [
		...(config.items.water.interval ?? []).filter((timer) => timer.uid !== "phase"),
		{
			uid: "phase",
			intervalMs: 10000,
			type: "sequence",
			outcome: [],
		},
	];
	const home = readSpaceInstanceIdFn({
		spaceUid: "home",
	});
	const remote = readSpaceInstanceIdFn({
		spaceUid: "room-7",
	});
	const room = readSpaceInstanceIdFn({
		spaceUid: "home",
		ownerItemId: "container",
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: "runtime:forge",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			const paid = yield* readRuntimeFx();
			const source: RuntimeSchema.Type = {
				...paid,
				spaceUidByInstance: {
					...paid.spaceUidByInstance,
					[remote]: "room-7",
					[room]: "home",
				},
				items: [
					...paid.items,
					{
						id: "container",
						item: config.items.water,
						revision: "container",
						inventories: {
							home: room,
						},
						schedule: {
							phase: {
								remainingMs: 10000,
								pulseSequence: 0,
							},
						},
						location: {
							scope: "board",
							space: home,
							position: {
								x: 1,
								y: 0,
							},
						},
					},
					{
						id: "interior",
						item: config.items.tool,
						revision: "interior",
						location: {
							scope: "board",
							space: room,
							position: {
								x: 0,
								y: 0,
							},
						},
					},
				],
				jobQueue: [
					{
						id: "queued",
						ownerItemId: "runtime:forge",
						executionUid: paid.jobs[0].executionUid,
					},
				],
				defaultProductionByOwnerItemId: {
					"runtime:forge": "line:forge:run",
				},
			};
			const other = {
				items: paid.items.map((item) => ({
					...item,
					id: `other:${item.id}`,
					location: {
						...item.location,
						space: remote,
					},
				})),
				jobs: paid.jobs.map((job) => ({
					...job,
					id: `other:${job.id}`,
					ownerItemId: `other:${job.ownerItemId}`,
				})),
				jobQueue: source.jobQueue.map((request) => ({
					...request,
					id: `other:${request.id}`,
					ownerItemId: `other:${request.ownerItemId}`,
				})),
				defaultProductionByOwnerItemId: {
					"other:runtime:forge": "line:forge:run",
				},
			};
			const before = {
				...source,
				items: [
					...source.items,
					...other.items,
				],
				jobs: [
					...source.jobs,
					...other.jobs,
				],
				jobQueue: [
					...source.jobQueue,
					...other.jobQueue,
				],
				defaultProductionByOwnerItemId: {
					...source.defaultProductionByOwnerItemId,
					...other.defaultProductionByOwnerItemId,
				},
			};
			yield* assertRuntimeFx({
				runtime: before,
			});
			const transition = yield* resetSpaceRuntimeFx({
				runtime: before,
				space: home,
				spaceUid: "replacement",
			});
			const after = transition.runtime;
			yield* assertRuntimeFx({
				runtime: after,
			});
			expect(before.jobs).toHaveLength(2);
			expect(after.items.filter(({ id }) => id.startsWith("other:"))).toEqual(other.items);
			expect(after.jobs).toEqual(other.jobs);
			expect(after.jobQueue).toEqual(other.jobQueue);
			expect(after.defaultProductionByOwnerItemId).toEqual(
				other.defaultProductionByOwnerItemId,
			);
			expect(after.items.some(({ id }) => source.items.some((item) => item.id === id))).toBe(
				false,
			);
			expect(after.spaceUidByInstance).toEqual({
				[home]: "replacement",
				[remote]: "room-7",
			});
			expect(after.items.filter(({ id }) => !id.startsWith("other:"))).toMatchObject([
				{
					item: {
						uid: "tool",
					},
					location: {
						scope: "board",
						space: home,
						position: {
							x: 1,
							y: 0,
						},
					},
				},
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("discards the owner and its active paid Job when replacing its Space", () => {
	const config = createJobTestConfig();
	config.spaces.push({
		uid: "replacement",
		title: "Replacement",
		atmosphereUid: "atmosphere:default",
		width: 2,
		height: 1,
		mask: [],
		conditions: [],
		board: [
			{
				itemUid: "tool",
				x: 1,
				y: 0,
			},
		],
	});
	config.items.forge.production!.lines[0].input = [];
	delete config.items.forge.production!.lines[0].available;
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "runtime:forge",
				itemUid: "forge",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			yield* startLineFx({
				ownerItemId: "runtime:forge",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			const before = yield* readRuntimeFx();
			expect(before.jobs).toHaveLength(1);
			const transition = yield* resetSpaceRuntimeFx({
				runtime: before,
				space: before.currentSpace,
				spaceUid: "replacement",
			});
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			expect(transition.removed.map(({ id }) => id)).toContain("runtime:forge");
			expect(transition.runtime.items.map(({ item }) => item.uid)).toEqual([
				"tool",
			]);
			expect(transition.runtime.jobs).toEqual([]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
