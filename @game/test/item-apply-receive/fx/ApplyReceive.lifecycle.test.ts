import type { z } from "zod";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import {
	InteractionTestUids as U,
	interactionCheckpointFn,
	exactDropCommandFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
const L = {
	child: 18,
	material: 19,
	childMaterial: 308,
	stockMaterial: 309,
	childArtwork: 409,
	stockArtwork: 410,
	interaction: 601,
	charge: 701,
	oldEnergy: 702,
	coincidental: 703,
	removed: 704,
	newEnergy: 705,
	newCounter: 706,
	sourceLine: 801,
	targetLine: 802,
	childLine: 803,
	sourcePhase: 901,
	targetPhase: 902,
	resultPhase: 903,
	sourceInterval: 904,
} as const;
const R = {
	source: {
		id: 1001,
		revision: 2001,
	},
	target: {
		id: 1002,
		revision: 2002,
	},
	child: {
		id: 1003,
		revision: 2003,
	},
	unrelated: {
		id: 1004,
		revision: 2004,
	},
	stock: {
		id: 1005,
		revision: 2005,
	},
	sourceStock: {
		id: 1006,
		revision: 2006,
	},
	targetStock: {
		id: 1007,
		revision: 2007,
	},
	sourceJob: 3001,
	targetJob: 3002,
	unrelatedJob: 3003,
	childJob: 3004,
	sourceInventory: 2,
	targetInventory: 3,
} as const;
const home = 1;
const baseItem = (uid: number, title: string, materialUid: number) => ({
	ui: "detail" as const,
	trigger: "open" as const,
	conditions: [],
	uid,
	title,
	artwork: {
		scale: 0.8,
		materialUid,
	},
});
const production = (uid: number, title: string) => ({
	lines: [
		{
			uid,
			title,
			input: [
				{
					type: "materials" as const,
					query: {
						distance: "far" as const,
						selector: {
							type: "item" as const,
							itemUid: L.material,
						},
					},
					quantity: 1,
				},
			],
			outcome: {
				type: "sequence",
				outcome: [],
			},
			runtimeMs: 1000,
			ui: "default" as const,
		},
	],
});
const createLifecycleConfig = ({
	action = "consume",
	effect = "keep",
	sourceProducer = false,
	targetProducer = false,
	resultDurationMs,
	targetDurationMs,
}: {
	action?: "consume" | "use";
	effect?: "keep" | "remove" | "replace";
	sourceProducer?: boolean;
	targetProducer?: boolean;
	resultDurationMs?: number;
	targetDurationMs?: number;
} = {}) =>
	GameConfigSchema.parse({
		groups: [],
		counters: [
			{
				uid: L.charge,
				title: "Charge",
			},
			{
				uid: L.oldEnergy,
				title: "Energy",
			},
			{
				uid: L.coincidental,
				title: "Shared charge",
			},
			{
				uid: L.removed,
				title: "Removed",
			},
			{
				uid: L.newEnergy,
				title: "Renamed player label",
			},
			{
				uid: L.newCounter,
				title: "New",
			},
		],
		materials: [
			createTestMaterial(U.sourceMaterial, U.sourceArtwork),
			createTestMaterial(U.targetMaterial, U.targetArtwork),
			createTestMaterial(U.resultMaterial, U.resultArtwork),
			createTestMaterial(L.childMaterial, L.childArtwork),
			createTestMaterial(L.stockMaterial, L.stockArtwork),
		],
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		cursors: {},
		resources: {
			hero: U.hero,
		},
		meta: {
			id: "game:interactions-lifecycle",
			title: "Apply/Receive lifecycle",
			defaultSpaceSize: {
				width: 6,
				height: 2,
			},
		},
		start: {
			time: 720,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: {
			[U.source]: {
				...baseItem(U.source, "Source", U.sourceMaterial),
				...(sourceProducer
					? {
							production: production(L.sourceLine, "Source"),
						}
					: {}),
				interactions: [
					{
						uid: L.interaction,
						on: "apply",
						selector: {
							type: "item",
							itemUid: U.target,
						},
						dragged: {
							type: "sequence",
							outcome: [
								action === "consume"
									? {
											type: "remove",
										}
									: {
											type: "item",
											subject: "self",
											placement: "drop",
										},
							],
						},
						...(effect === "keep"
							? {}
							: {
									receiver: {
										type: "sequence",
										outcome: [
											effect === "replace"
												? {
														type: "replace",
														itemUid: U.result,
													}
												: {
														type: "remove",
													},
										],
									},
								}),
					},
				],
			},
			[U.target]: {
				...baseItem(U.target, "Target", U.targetMaterial),
				...(targetProducer
					? {
							production: production(L.targetLine, "Target"),
						}
					: {}),
				...(targetDurationMs === undefined
					? {}
					: {
							interval: [
								{
									uid: L.targetPhase,
									intervalMs: targetDurationMs,
									type: "sequence",
									outcome: [],
								},
							],
						}),
			},
			[L.child]: {
				...baseItem(L.child, "Child", L.childMaterial),
				production: production(L.childLine, "Child"),
			},
			[L.material]: baseItem(L.material, "Material", L.stockMaterial),
			[U.result]: {
				...baseItem(U.result, "Result", U.resultMaterial),
				...(resultDurationMs === undefined
					? {}
					: {
							interval: [
								{
									uid: L.resultPhase,
									intervalMs: resultDurationMs,
									type: "sequence",
									outcome: [],
								},
							],
						}),
			},
		},
		spaces: [
			{
				uid: U.home,
				title: "home",
				width: 6,
				height: 2,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
	});
const boardItem = (
	reference: {
		readonly id: number;
		readonly revision: number;
	},
	itemUid: number,
	x: number,
	space = home,
): z.infer<typeof StateSchema>["items"][number] => ({
	...reference,
	itemUid,
	location: {
		space,
		position: {
			x,
			y: 0,
		},
	},
});
const stateFn = (items: z.infer<typeof StateSchema>["items"]): z.infer<typeof StateSchema> => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: home,
	spaces: [
		{
			id: home,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.home,
		},
	],
	items,
	jobs: [],
});
const jobFn = (id: number, ownerItemId: number, productionUid: number) => ({
	id,
	ownerItemId,
	productionUid,
	durationMs: 1000,
	remainingMs: 1000,
});
const attemptInteractionFx = ({
	config,
	checkpoint,
}: {
	config: GameConfigSchema.Type;
	checkpoint: CheckpointSchema.Type;
}) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(config, checkpoint),
				before = fixture.readCheckpointFn();
			const source = before.state.items.find(({ id }) => id === 1001),
				target = before.state.items.find(({ id }) => id === 1002);
			if (!source || !target)
				throw new Error("Expected exact authored interaction participants.");
			const { result: attempt, reply } = fixture.dropFn(exactDropCommandFn(source, target));
			return {
				before: before.state,
				after: fixture.readCheckpointFn().state,
				attempt,
				events: reply.events,
				beforeCheckpoint: before,
				afterCheckpoint: fixture.readCheckpointFn(),
			};
		}),
	);

it("allows a busy Apply source to change Counters and relocate or retire without settling paid work", async () => {
	for (const action of [
		"consume",
		"use",
	] as const) {
		const config = createLifecycleConfig({
			action,
			sourceProducer: true,
		});

		config.items[U.source].counters = [
			{
				uid: L.charge,
				initial: 5,
				min: 0,
				max: 10,
			},
		];
		const branch = config.items[U.source].interactions?.[0]?.dragged;
		if (branch?.type !== "sequence") throw new Error("Expected source Sequence.");
		branch.outcome.unshift({
			type: "counter",
			counterUid: L.charge,
			delta: -1,
		});
		const recipe = config.items[U.source].production?.lines[0];
		if (recipe === undefined) throw new Error("Expected source Production.");
		recipe.outcome = {
			type: "sequence",
			outcome: [
				{
					type: "item",
					subject: "item",
					itemUid: U.result,
					placement: "drop",
					quantity: {
						min: 1,
						max: 1,
					},
				},
			],
		};
		const state = stateFn([
			{
				...boardItem(R.source, U.source, 0),
				counters: {
					[L.charge]: {
						min: 0,
						max: 10,
						value: 5,
					},
				},
			},
			boardItem(R.target, U.target, 3),
		]);
		state.jobs = [
			jobFn(R.sourceJob, R.source.id, L.sourceLine),
		];
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(state),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		const source = result.after.items.find(({ id }) => id === R.source.id);
		if (action === "use") {
			expect(source?.counters?.[L.charge]?.value).toBe(4);
			expect(source?.location).not.toEqual(result.before.items[0].location);
			expect(result.after.jobs).toEqual(result.before.jobs);
		} else {
			expect(source).toBeUndefined();
			expect(result.after.jobs).toEqual([]);
			expect(result.events).toContainEqual(
				expect.objectContaining({
					type: "job:aborted",
					jobId: R.sourceJob,
					reason: "owner-removed",
				}),
			);
			expect(result.events).toContainEqual(
				expect.objectContaining({
					type: "item:removed",
					snapshot: expect.objectContaining({
						counters: {
							[L.charge]: {
								min: 0,
								max: 10,
								value: 4,
							},
						},
					}),
				}),
			);
		}
		expect(
			result.events.some(
				(event) =>
					typeof event === "object" &&
					event !== null &&
					Reflect.get(event, "type") === "job:completed",
			),
		).toBe(false);
		expect(
			result.after.items.some(
				({ itemUid }) => itemUid === L.material || itemUid === U.result,
			),
		).toBe(false);
	}
});

it("destroys a removed source's Inventory work while preserving unrelated paid work", async () => {
	const inventory = R.sourceInventory;
	const state = stateFn([
		{
			...boardItem(R.source, U.source, 0),
		},
		boardItem(R.target, U.target, 1),
		boardItem(R.unrelated, L.child, 2),
		boardItem(R.child, L.child, 0, inventory),
	]);
	state.spaces.push({
		id: inventory,
		ownerId: R.source.id,
		creatingDef: U.home,
		activeDef: U.home,
	});
	state.currentSpace = inventory;
	state.jobs = [
		jobFn(R.unrelatedJob, R.unrelated.id, L.childLine),
		jobFn(R.childJob, R.child.id, L.childLine),
		jobFn(R.sourceJob, R.source.id, L.sourceLine),
	];
	const result = await Effect.runPromise(
		attemptInteractionFx({
			config: createLifecycleConfig({
				sourceProducer: true,
			}),
			checkpoint: interactionCheckpointFn(state),
		}),
	);
	expect(result.attempt.kind).toBe("interaction");
	expect(result.after.items.map(({ id }) => id)).toEqual([
		R.target.id,
		R.unrelated.id,
	]);
	expect(result.after.jobs).toEqual([
		state.jobs[0],
	]);
	expect(result.after.spaces).toEqual([
		{
			id: home,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.home,
		},
	]);
	expect(result.after.currentSpace).toBe(home);
});

it("keeps a busy target or retires it through ordinary Remove and Replace cleanup", async () => {
	for (const effect of [
		"keep",
		"remove",
		"replace",
	] as const) {
		const state = stateFn([
			boardItem(R.source, U.source, 0),
			boardItem(R.target, U.target, 1),
			boardItem(R.stock, L.material, 2),
		]);
		state.jobs = [
			jobFn(R.targetJob, R.target.id, L.targetLine),
		];
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config: createLifecycleConfig({
					effect,
					targetProducer: true,
				}),
				checkpoint: interactionCheckpointFn(state),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		if (effect === "keep") {
			expect(result.after.jobs).toEqual(result.before.jobs);
			expect(result.after.items.find(({ id }) => id === R.target.id)?.itemUid).toBe(U.target);
		} else {
			expect(result.after.jobs).toEqual([]);
			expect(result.after.items.some(({ id }) => id === R.target.id)).toBe(false);
		}
		expect(result.after.items.find(({ id }) => id === R.stock.id)).toEqual(
			result.before.items.find(({ id }) => id === R.stock.id),
		);
	}
});

it("preserves a moved source's schedule and Inventory and destroys them on explicit Remove", async () => {
	for (const action of [
		"use",
		"consume",
	] as const) {
		const config = createLifecycleConfig({
			action,
			sourceProducer: true,
		});

		config.items[U.source].interval = [
			{
				uid: L.sourceInterval,
				intervalMs: 5000,
				type: "sequence",
				outcome: [],
			},
		];
		config.items[U.source].interval = [
			...(config.items[U.source].interval ?? []).filter(
				(timer) => timer.uid !== L.sourcePhase,
			),
			{
				uid: L.sourcePhase,
				intervalMs: 10000,
				type: "sequence",
				outcome: [],
			},
		];
		const inventory = R.sourceInventory;
		const state = stateFn([
			{
				...boardItem(R.source, U.source, 0),
				schedule: {
					[L.sourceInterval]: {
						remainingMs: 3_000,
					},
					[L.sourcePhase]: {
						remainingMs: 8_000,
					},
				},
			},
			boardItem(R.target, U.target, 3),
			boardItem(R.sourceStock, L.material, 0, inventory),
		]);
		state.spaces.push({
			id: inventory,
			ownerId: R.source.id,
			creatingDef: U.home,
			activeDef: U.home,
		});
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config,
				checkpoint: interactionCheckpointFn(state),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		if (action === "use") {
			expect(result.after.items.find(({ id }) => id === R.source.id)).toMatchObject({
				location: {
					space: home,
					position: {
						x: 2,
						y: 0,
					},
				},
				schedule: result.before.items[0].schedule,
			});
			expect(
				result.after.spaces.find(
					(row) => row.ownerId === R.source.id && row.creatingDef === U.home,
				),
			).toEqual(
				result.before.spaces.find(
					(row) => row.ownerId === R.source.id && row.creatingDef === U.home,
				),
			);
			expect(result.after.items.find(({ id }) => id === R.sourceStock.id)).toEqual(
				result.before.items[2],
			);
		} else {
			expect(
				result.after.items.some(({ id }) => id === R.source.id || id === R.sourceStock.id),
			).toBe(false);
		}
	}
});

it("initializes replacement state through the canonical runtime-item constructor", async () => {
	const config = createLifecycleConfig({
		effect: "replace",
	});

	config.items[U.target].counters = [
		{
			uid: L.oldEnergy,
			initial: 2,
			min: 0,
			max: 10,
		},
		{
			uid: L.coincidental,
			initial: 1,
			min: 0,
			max: 10,
		},
		{
			uid: L.removed,
			initial: 4,
			min: 0,
			max: 10,
		},
	];
	config.items[U.result].counters = [
		{
			uid: L.newEnergy,
			initial: 2,
			min: 0,
			max: 5,
		},
		{
			uid: L.coincidental,
			initial: 3,
			min: 0,
			max: 10,
		},
		{
			uid: L.newCounter,
			initial: 7,
			min: 0,
			max: 10,
		},
	];
	const interaction = config.items[U.source].interactions?.[0];
	if (interaction === undefined) throw new Error("Expected replacement interaction.");
	const replacement = interaction.receiver;
	if (replacement?.type !== "sequence") throw new Error("Expected replacement sequence.");
	interaction.receiver = {
		...replacement,
		outcome: [
			{
				type: "counter",
				counterUid: L.coincidental,
				delta: 5,
			},
			...replacement.outcome,
		],
	};
	const state = stateFn([
		boardItem(R.source, U.source, 0),
		{
			...boardItem(R.target, U.target, 1),
			counters: {
				[L.oldEnergy]: {
					min: 0,
					max: 10,
					value: 9,
				},
				[L.coincidental]: {
					min: 0,
					max: 10,
					value: 1,
				},
				[L.removed]: {
					min: 0,
					max: 10,
					value: 4,
				},
			},
		},
	]);
	const result = await Effect.runPromise(
		attemptInteractionFx({
			config,
			checkpoint: interactionCheckpointFn(state),
		}),
	);
	expect(result.attempt.kind).toBe("interaction");
	const replaced = result.after.items.find((item) => item.itemUid === U.result);
	expect(result.after.items.some(({ id }) => id === R.target.id)).toBe(false);
	expect(replaced?.id).not.toEqual(result.before.items[1].id);
	expect(replaced?.revision).not.toEqual(result.before.items[1].revision);
	expect(replaced?.location).toEqual(result.before.items[1].location);
	expect(replaced?.counters).toEqual({
		[L.newEnergy]: {
			min: 0,
			max: 5,
			value: 2,
		},
		[L.coincidental]: {
			min: 0,
			max: 10,
			value: 3,
		},
		[L.newCounter]: {
			min: 0,
			max: 10,
			value: 7,
		},
	});
});

it("replaces a temporary target and initializes the result's own lifetime", async () => {
	const state = stateFn([
		boardItem(R.source, U.source, 0),
		{
			...boardItem(R.target, U.target, 1),
			schedule: {
				[L.targetPhase]: {
					remainingMs: 123_000,
				},
			},
		},
	]);
	const result = await Effect.runPromise(
		attemptInteractionFx({
			config: createLifecycleConfig({
				effect: "replace",
				resultDurationMs: 10_000,
				targetDurationMs: 300_000,
			}),
			checkpoint: interactionCheckpointFn(state),
		}),
	);
	expect(result.attempt.kind).toBe("interaction");
	expect(result.after.items.find((item) => item.itemUid === U.result)).toMatchObject({
		schedule: {
			[L.resultPhase]: {
				remainingMs: 10_000,
			},
		},
	});
});

it("destroys the target's real Inventory contents through both Remove and Replace", async () => {
	for (const effect of [
		"replace",
		"remove",
	] as const) {
		const inventory = R.targetInventory;
		const state = stateFn([
			boardItem(R.source, U.source, 0),
			{
				...boardItem(R.target, U.target, 1),
			},
			boardItem(R.targetStock, L.material, 0, inventory),
		]);
		state.spaces.push({
			id: inventory,
			ownerId: R.target.id,
			creatingDef: U.home,
			activeDef: U.home,
		});
		const result = await Effect.runPromise(
			attemptInteractionFx({
				config: createLifecycleConfig({
					effect,
					targetProducer: true,
				}),
				checkpoint: interactionCheckpointFn(state),
			}),
		);
		expect(result.attempt.kind).toBe("interaction");
		expect(
			result.after.items.some(({ id }) => id === R.target.id || id === R.targetStock.id),
		).toBe(false);
		expect(result.after.spaces).toEqual([
			{
				id: home,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
		]);
	}
});
