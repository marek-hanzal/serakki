import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { constantLineConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { expect, it } from "vitest";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig, prepareJobLineFx } from "~test/line-execution/support/jobTestConfig";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("replaces one space and its full ownership tree while retaining another space's work", () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		spaces: [
			...base.spaces,
			{
				atmosphereUid: "atmosphere:default",
				uid: "replacement",
				title: "Replacement",
				width: 2,
				height: 1,
				board: [
					{
						itemUid: "tool",
						x: 1,
						y: 0,
					},
				],
			},
		],
		items: {
			...base.items,
			water: {
				...base.items.water,
				lines: [
					{
						...constantLineConditions,
						uid: "water:buffer",
						title: "Buffer",
						description: "Buffer",
						input: [
							{
								type: "materials",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "tool",
									},
								},
								quantity: {
									min: 1,
									max: 1,
								},
								mode: "consume",
							},
						],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "water:buffer",
							lineUid: "water:buffer",
							runtimeMs: 1000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
				lifetime: {
					durationMs: 10000,
					lines: [],
				},
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: "runtime:forge",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			const prepared = yield* readRuntimeFx();
			const buffered = prepared.items.find(
				(item) => item.item.uid === "water" && item.location.scope === "board",
			)!;
			const travelling = prepared.items.find(
				(item) =>
					item.item.uid === "water" &&
					item.location.scope === "board" &&
					item.id !== buffered.id,
			)!;
			const source: RuntimeSchema.Type = {
				...prepared,
				spaceUidByInstance: {
					...prepared.spaceUidByInstance,
					[readSpaceInstanceIdFn({
						spaceUid: "room-7",
					})]: "room-7",
				},
				items: [
					...prepared.items.map((item) => {
						if (item.id === buffered.id)
							return {
								...item,
								location: {
									scope: "input" as const,
									ownerItemId: "buffer-owner",
									executionUid: readLineExecutionUidFn({
										type: "production",
										uid: "line:forge:run",
									}),
									inputIndex: 0,
								},
							};
						if (item.id === travelling.id && item.location.scope === "board")
							return {
								...item,
								location: {
									scope: "delivery" as const,
									phase: "outbound" as const,
									generation: 0,
									remainingDurationMs: 100,
									origin: item.location,
									target: {
										kind: "line-input" as const,
										ownerItemId: "buffer-owner",
										executionUid: readLineExecutionUidFn({
											type: "production",
											uid: "line:forge:run",
										}),
										inputIndex: 0,
									},
								},
							};
						return item;
					}),
					{
						id: "buffer-owner",
						revision: "buffer-owner-revision",
						item: config.items.forge!,
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 4,
								y: 0,
							},
						},
					},
					{
						id: "nested-tool",
						revision: "nested-revision",
						item: config.items.tool!,
						location: {
							scope: "input",
							ownerItemId: buffered.id,
							executionUid: readLineExecutionUidFn({
								type: "production",
								uid: "water:buffer",
							}),
							inputIndex: 0,
						},
					},
				],
				jobQueue: [
					{
						id: "queued-forge",
						ownerItemId: "runtime:forge",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
					},
				],
				defaultProductionByOwnerItemId: {
					"runtime:forge": "line:forge:run",
					[buffered.id]: "water:buffer",
				},
			};
			// Duplicate complete runtime work with explicit independent IDs in space 7.
			const ids = new Map([
				...source.items.map(
					({ id }) =>
						[
							id,
							`other:${id}`,
						] as const,
				),
				...source.jobs.map(
					({ id }) =>
						[
							id,
							`other:${id}`,
						] as const,
				),
			]);
			const other: RuntimeSchema.Type = {
				...source,
				items: source.items.map((item) => ({
					...item,
					id: ids.get(item.id)!,
					location: match(item.location)
						.with(
							{
								scope: "board",
							},
							(location) => ({
								...location,
								space: readSpaceInstanceIdFn({
									spaceUid: "room-7",
								}),
							}),
						)
						.with(
							{
								scope: "input",
							},
							(location) => ({
								...location,
								ownerItemId: ids.get(location.ownerItemId)!,
							}),
						)
						.with(
							{
								scope: "delivery",
								phase: "outbound",
							},
							(location) => ({
								...location,
								origin: {
									...location.origin,
									space: readSpaceInstanceIdFn({
										spaceUid: "room-7",
									}),
								},
								target: {
									...location.target,
									ownerItemId: ids.get(location.target.ownerItemId)!,
								},
							}),
						)
						.with(
							{
								scope: "job",
							},
							{
								scope: "reserved",
							},
							(location) => ({
								...location,
								jobId: ids.get(location.jobId)!,
							}),
						)
						.otherwise((location) => location),
				})),
				jobs: source.jobs.map((job) => ({
					...job,
					id: ids.get(job.id)!,
					ownerItemId: ids.get(job.ownerItemId)!,
				})),
				jobQueue: source.jobQueue.map((request) => ({
					...request,
					id: `other:${request.id}`,
					ownerItemId: ids.get(request.ownerItemId)!,
				})),
				defaultProductionByOwnerItemId: Object.fromEntries(
					Object.entries(source.defaultProductionByOwnerItemId).map(([id, lineUid]) => [
						ids.get(id)!,
						lineUid,
					]),
				),
			};
			const before: RuntimeSchema.Type = {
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
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				spaceUid: "replacement",
			});
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			return {
				before,
				other,
				after: transition.runtime,
				removedIds: source.items.map(({ id }) => id),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.before.jobs).toHaveLength(2);
	expect(result.before.items.some((item) => item.location.scope === "delivery")).toBe(true);
	expect(result.before.items.some((item) => item.location.scope === "reserved")).toBe(true);
	expect(result.before.items.some((item) => item.schedule !== undefined)).toBe(true);
	expect(result.after.items.filter((item) => item.id.startsWith("other:"))).toEqual(
		result.other.items,
	);
	expect(result.after.jobs).toEqual(result.other.jobs);
	expect(result.after.jobQueue).toEqual(result.other.jobQueue);
	expect(result.after.defaultProductionByOwnerItemId).toEqual(
		result.other.defaultProductionByOwnerItemId,
	);
	expect(result.after.items.some(({ id }) => result.removedIds.includes(id))).toBe(false);
	const created = result.after.items.filter((item) => !item.id.startsWith("other:"));
	expect(created).toHaveLength(1);
	expect(created[0]).toMatchObject({
		item: {
			uid: "tool",
		},
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 1,
				y: 0,
			},
		},
	});
	expect(
		result.after.spaceUidByInstance[
			readSpaceInstanceIdFn({
				spaceUid: "home",
			})
		],
	).toBe("replacement");
	expect(
		result.after.spaceUidByInstance[
			readSpaceInstanceIdFn({
				spaceUid: "room-7",
			})
		],
	).toBe(
		result.before.spaceUidByInstance[
			readSpaceInstanceIdFn({
				spaceUid: "room-7",
			})
		],
	);
});

it("discards a self-depleted or departed owner and its active job when replacing its origin space", () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		spaces: [
			...base.spaces,
			{
				atmosphereUid: "atmosphere:default",
				uid: "replacement",
				title: "Replacement",
				width: 2,
				height: 1,
				board: [
					{
						itemUid: "tool",
						x: 1,
						y: 0,
					},
				],
			},
		],
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				lines: [
					{
						...constantLineConditions,
						uid: "line:forge:run",
						title: "Run",
						description: "Spend the final unit.",
						input: [
							{
								type: "units" as const,
								query: {
									distance: "self" as const,
									selector: {
										type: "item" as const,
										itemUid: "forge",
									},
								},
								units: {
									from: "self",
									cost: 1,
								},
							},
						],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:forge:run",
							lineUid: "line:forge:run",
							runtimeMs: 1000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
				units: {
					amount: 1,
					lines: [],
				},
			},
		},
	});
	const result = Effect.runSync(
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
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			const before = yield* readRuntimeFx();
			yield* assertRuntimeFx({
				runtime: before,
			});
			const transition = yield* resetSpaceRuntimeFx({
				runtime: before,
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				spaceUid: "replacement",
			});
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			const departed = {
				...before,
				items: before.items.map((item) =>
					item.id === "runtime:forge" && item.location.scope === "board"
						? {
								...item,
								location: {
									scope: "terminal" as const,
									origin: item.location,
								},
							}
						: item,
				),
				jobs: before.jobs.map((job) => ({
					...job,
					terminalCause: undefined,
				})),
			} satisfies RuntimeSchema.Type;
			yield* assertRuntimeFx({
				runtime: departed,
			});
			const departedTransition = yield* resetSpaceRuntimeFx({
				runtime: departed,
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				spaceUid: "replacement",
			});
			yield* assertRuntimeFx({
				runtime: departedTransition.runtime,
			});
			return {
				before,
				transition,
				departedTransition,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.before.items.find((item) => item.id === "runtime:forge")?.location.scope).toBe(
		"board",
	);
	expect(result.before.jobs).toHaveLength(1);
	for (const transition of [
		result.transition,
		result.departedTransition,
	]) {
		expect(transition.removed.map((item) => item.id)).toContain("runtime:forge");
		expect(transition.runtime.items.map((item) => item.item.uid)).toEqual([
			"tool",
		]);
		expect(transition.runtime.jobs).toEqual([]);
	}
});
