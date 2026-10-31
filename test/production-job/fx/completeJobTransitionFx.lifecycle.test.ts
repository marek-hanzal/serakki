import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, type Layer } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import type { GameLayerFx } from "~test/support/GameLayerFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";

const outcome = [
	{
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed" as const,
				outcome: [
					{
						type: "item" as const,
						itemUid: "item:gift",
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop" as const,
						...constantOutcomeConditions,
					},
				],
			},
		],
	},
];

const base = (id: string) => ({
	uid: id,

	title: id,
	description: id,
	ui: "default" as const,
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const lifecycleConfig = GameConfigSchema.parse({
	...constantConditions,
	materials: [
		"producer:trader",
		"producer:phoenix",
		"producer:terminal",
		"producer:terminal-rejected",
		"producer:finite-queue",
		"item:material",
		"item:gift",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:completion-lifecycle",
		title: "Completion lifecycle",
		board: {
			width: 3,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		"producer:trader": {
			...base("producer:trader"),

			units: {
				amount: 1,
			},
			maxQueueSize: 1,
			lines: [
				{
					...constantLineConditions,
					uid: "line:trader:trade",
					title: "Trade",
					description: "Trade once.",
					runtimeMs: 200,
					input: [
						{
							type: "materials",
							units: {
								from: "self",
								cost: 1,
							},
							query: {
								distance: "far" as const,
								selector: {
									type: "item",
									itemUid: "item:material",
								},
							},
							quantity: {
								min: 1,
								max: 1,
							},
						},
					],
					outcome,
				},
				{
					...constantLineConditions,
					uid: "line:trader:stored",
					title: "Stored material",
					description: "Hold material for another trade.",
					runtimeMs: 200,
					input: [
						{
							type: "materials",
							query: {
								distance: "far" as const,
								selector: {
									type: "item",
									itemUid: "item:material",
								},
							},
							quantity: {
								min: 1,
								max: 1,
							},
						},
					],
				},
			],
		},
		"producer:phoenix": {
			...base("producer:phoenix"),

			units: {
				amount: 1,
			},
			maxQueueSize: 1,
			lines: [
				{
					...constantLineConditions,
					uid: "line:phoenix:renew",
					title: "Renew",
					description: "Consume this owner and create a fresh identity.",
					runtimeMs: 200,
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:phoenix",
								},
							},
							units: {
								from: "self",
								cost: 1,
							},
						},
					],
					outcome: [
						{
							...constantOutcomeConditions,
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "item" as const,
											itemUid: "producer:phoenix",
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
				},
			],
		},
		"producer:terminal": {
			...base("producer:terminal"),
			units: {
				amount: 1,
			},
			maxQueueSize: 1,
			lines: [
				{
					...constantLineConditions,
					uid: "line:terminal:work",
					title: "Work",
					description: "Produce before death.",
					runtimeMs: 200,
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:terminal",
								},
							},
							units: {
								from: "self",
								cost: 1,
							},
						},
					],
					outcome,
				},
				{
					...constantLineConditions,
					uid: "line:terminal:end",
					title: "End",
					description: "Wait before removal.",
					trigger: "item-termination",
					terminationCause: "depleted" as const,
					runtimeMs: 300,
					input: [],
				},
			],
		},
		"producer:terminal-rejected": {
			...base("producer:terminal-rejected"),
			units: {
				amount: 1,
			},
			maxQueueSize: 1,
			lines: [
				{
					...constantLineConditions,
					uid: "line:terminal-rejected:work",
					title: "Work",
					description: "Produce before death.",
					runtimeMs: 200,
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:terminal-rejected",
								},
							},
							units: {
								from: "self",
								cost: 1,
							},
						},
					],
					outcome,
				},
				{
					...constantLineConditions,
					uid: "line:terminal-rejected:end",
					title: "End",
					description: "Cannot pay for termination.",
					trigger: "item-termination",
					terminationCause: "depleted" as const,
					runtimeMs: 300,
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:terminal-rejected",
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
		},
		"producer:finite-queue": {
			...base("producer:finite-queue"),

			units: {
				amount: 2,
			},
			maxQueueSize: 3,
			lines: [
				{
					...constantLineConditions,
					uid: "line:finite-queue:work",
					title: "Finite queue work",
					description: "Runs only while the owner has units.",
					runtimeMs: 200,
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:finite-queue",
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
		},
		"item:material": {
			maxQueueSize: 1,
			lines: [],

			...base("item:material"),

			units: {
				amount: 2,
			},
		},
		"item:gift": {
			maxQueueSize: 1,
			lines: [],

			...base("item:gift"),
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 3,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const run = <A, E>(effect: Effect.Effect<A, E, Layer.Success<ReturnType<typeof GameLayerFx>>>) =>
	Effect.runSync(
		effect.pipe(
			useGameFx({
				config: lifecycleConfig,
			}),
		),
	);

describe("job completion unit lifecycle", () => {
	it("removes a depleted producer and its remaining queue", () => {
		const result = run(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: "runtime:finite-queue",
					itemUid: "producer:finite-queue",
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
				const blockedOwner = yield* spawnItemFx({
					id: "runtime:blocked-trader",
					itemUid: "producer:trader",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 2,
							y: 0,
						},
					},
				});
				for (let index = 0; index < 3; index += 1) {
					yield* enqueueLineFx({
						ownerItemId: owner.id,
						lineUid: "line:finite-queue:work",
					});
				}
				const blockedRequest = yield* enqueueLineFx({
					ownerItemId: blockedOwner.id,
					lineUid: "line:trader:trade",
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 400,
				});
				return {
					blockedOwner,
					blockedRequest,
					runtime: yield* readRuntimeFx(),
				};
			}),
		);

		expect(result.runtime.items.map((item) => item.id)).toEqual([
			result.blockedOwner.id,
		]);
		expect(result.runtime.jobs).toEqual([]);
		expect(result.runtime.jobQueue).toEqual([
			result.blockedRequest,
		]);
	});

	it("keeps a self-depleted producer visible until its job completes and drops into its freed cell", () => {
		const result = run(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: "runtime:trader",
					itemUid: "producer:trader",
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
				const material = yield* spawnItemFx({
					id: "runtime:material",
					itemUid: "item:material",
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
				yield* bufferInputMaterialForTestFx({
					ownerItemId: owner.id,
					lineUid: "line:trader:trade",
					inputIndex: 0,
					sourceItemId: material.id,
					sourceItemRevision: material.revision,
				});
				yield* spawnItemFx({
					id: "runtime:material:spare",
					itemUid: "item:material",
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

				yield* startLineFx({
					ownerItemId: owner.id,
					lineUid: "line:trader:trade",
				});
				const started = yield* readRuntimeFx();
				const startEvents = (yield* (yield* CommittedTransitionsFx).read).events;
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				const midway = yield* readRuntimeFx();
				const midwayEvents = (yield* (yield* CommittedTransitionsFx).read).events;
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				return {
					started,
					startEvents,
					midway,
					midwayEvents,
					completed: yield* readRuntimeFx(),
					completionEvents: (yield* (yield* CommittedTransitionsFx).read).events,
				};
			}),
		);
		const runtime = result.completed;
		expect(
			result.started.items.find((item) => item.id === "runtime:trader")?.location,
		).toMatchObject({
			scope: "board",
			position: {
				x: 0,
				y: 0,
			},
		});
		expect(result.started.jobs).toHaveLength(1);
		expect(
			result.started.items.find((item) => item.id === "runtime:trader")?.remainingUnits,
		).toBe(0);
		expect(result.startEvents.map((event) => event.type)).not.toContain("item:depleted");
		expect(result.startEvents.map((event) => event.type)).not.toContain("item:disappeared");
		expect(
			result.midway.items.find((item) => item.id === "runtime:trader")?.location.scope,
		).toBe("board");
		expect(result.midway.items.some((item) => item.item.uid === "item:gift")).toBe(false);
		expect(result.midwayEvents.map((event) => event.type)).not.toContain("item:depleted");
		expect(result.completionEvents.map((event) => event.type)).toContain("item:depleted");

		expect(runtime.items.some((item) => item.item.uid === "producer:trader")).toBe(false);
		expect(runtime.items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					item: expect.objectContaining({
						uid: "item:gift",
					}),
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
				}),
				expect.objectContaining({
					item: expect.objectContaining({
						uid: "item:material",
					}),
				}),
			]),
		);
	});

	it("restores a self-depleted active job without releasing its Board cell early", () => {
		const state = run(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: "runtime:phoenix",
					itemUid: "producer:phoenix",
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
					ownerItemId: owner.id,
					lineUid: "line:phoenix:renew",
				});
				return fromRuntimeFn({
					runtime: yield* readRuntimeFx(),
				});
			}),
		);
		expect(state.jobs[0]?.terminalCause).toBe("depleted");
		const restored = Effect.runSync(
			Effect.gen(function* () {
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				const midway = yield* readRuntimeFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				return {
					midway,
					completed: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: lifecycleConfig,
					state,
				}),
			),
		);
		expect(
			restored.midway.items.find((item) => item.id === "runtime:phoenix")?.location.scope,
		).toBe("board");
		expect(restored.completed.items.some((item) => item.id === "runtime:phoenix")).toBe(false);
		expect(restored.completed.items.some((item) => item.item.uid === "producer:phoenix")).toBe(
			true,
		);
	});

	it("keeps a depleted owner on the Board until its accepted termination job completes", () => {
		const result = run(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: "runtime:terminal",
					itemUid: "producer:terminal",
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
					ownerItemId: owner.id,
					lineUid: "line:terminal:work",
				});
				const started = yield* readRuntimeFx();
				const startEvents = (yield* (yield* CommittedTransitionsFx).read).events;
				yield* runTickRuntimeByFx({
					elapsedMs: 200,
				});
				const afterWork = yield* readRuntimeFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				const duringTermination = yield* readRuntimeFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 300,
				});
				return {
					started,
					startEvents,
					afterWork,
					duringTermination,
					finished: yield* readRuntimeFx(),
					finishEvents: (yield* (yield* CommittedTransitionsFx).read).events,
				};
			}),
		);
		expect(
			result.started.items.find((item) => item.id === "runtime:terminal")?.location.scope,
		).toBe("board");
		expect(result.started.jobs).toHaveLength(1);
		expect(result.started.jobQueue).toMatchObject([
			{
				lineUid: "line:terminal:end",
			},
		]);
		expect(result.startEvents.map((event) => event.type)).not.toContain("item:disappeared");
		expect(
			result.afterWork.items.find((item) => item.item.uid === "item:gift")?.location,
		).toMatchObject({
			scope: "board",
			position: {
				x: 1,
				y: 0,
			},
		});
		expect(result.duringTermination.items.some((item) => item.id === "runtime:terminal")).toBe(
			true,
		);
		expect(result.finished.items.some((item) => item.id === "runtime:terminal")).toBe(false);
		expect(result.finishEvents.map((event) => event.type)).toContain("item:disappeared");
	});

	it("holds the cell through work when a selected termination line cannot be admitted", () => {
		const result = run(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					id: "runtime:terminal-rejected",
					itemUid: "producer:terminal-rejected",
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
					ownerItemId: owner.id,
					lineUid: "line:terminal-rejected:work",
				});
				const started = yield* readRuntimeFx();
				const startEvents = (yield* (yield* CommittedTransitionsFx).read).events;
				yield* runTickRuntimeByFx({
					elapsedMs: 200,
				});
				return {
					started,
					startEvents,
					completed: yield* readRuntimeFx(),
				};
			}),
		);
		expect(
			result.started.items.find((item) => item.id === "runtime:terminal-rejected")?.location
				.scope,
		).toBe("board");
		expect(result.started.jobQueue).toEqual([]);
		expect(result.startEvents.map((event) => event.type)).not.toContain("item:disappeared");
		expect(
			result.completed.items.find((item) => item.item.uid === "item:gift")?.location,
		).toMatchObject({
			scope: "board",
			position: {
				x: 0,
				y: 0,
			},
		});
	});

	it("preserves one impure stored input after depleted-owner outputs claim priority", () => {
		const state = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [
				{
					id: "runtime:trader",
					itemUid: "producer:trader",
					location: {
						scope: "terminal",
						origin: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 0,
								y: 0,
							},
						},
					},
					remainingUnits: 0,
				},
				{
					id: "runtime:consumed-material",
					itemUid: "item:material",
					location: {
						scope: "job",
						jobId: "job:trader",
						inputIndex: 0,
					},
				},
				{
					id: "runtime:buffered-material",
					itemUid: "item:material",
					location: {
						scope: "input",
						ownerItemId: "runtime:trader",
						lineUid: "line:trader:stored",
						inputIndex: 0,
					},
					remainingUnits: 1,
				},
			],
			jobQueue: [],
			jobs: [
				{
					id: "job:trader",
					ownerItemId: "runtime:trader",
					lineUid: "line:trader:trade",
					durationMs: 200,
					remainingMs: 200,
				},
			],
		} satisfies StateSchema.Type;
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* runTickRuntimeByFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config: lifecycleConfig,
					state,
				}),
			),
		);

		expect(runtime.items.some((item) => item.id === "runtime:trader")).toBe(false);
		expect(runtime.items.find((item) => item.item.uid === "item:gift")).toMatchObject({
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
		expect(runtime.items.find((item) => item.id === "runtime:buffered-material")).toMatchObject(
			{
				remainingUnits: 1,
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
			},
		);
	});
});
