import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
const baseItem = (uid: string) => ({
	...timeConditions,
	ui: "detail" as const,
	trigger: "open" as const,
	uid,
	title: uid,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${uid}`,
	},
});
const production = (uid: string) => ({
	lines: [
		{
			uid: `line:${uid}`,
			title: uid,
			input: [
				{
					type: "materials" as const,
					query: {
						distance: "far" as const,
						selector: {
							type: "item" as const,
							itemUid: "material",
						},
					},
					quantity: 1,
				},
			],
			outcome: {
				type: "sequence",
				outcome: [],
			},
			runtimeMs: 1_000,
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
		counters: [
			{
				uid: "charge",
				title: "Charge",
			},
			{
				uid: "old-energy",
				title: "Energy",
			},
			{
				uid: "coincidental",
				title: "Shared charge",
			},
			{
				uid: "removed",
				title: "Removed",
			},
			{
				uid: "new-energy",
				title: "Renamed player label",
			},
			{
				uid: "new",
				title: "New",
			},
		],
		materials: [
			"source",
			"target",
			"child",
			"result",
			"material",
		].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
		atmospheres: [
			{
				uid: "atmosphere:default",
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		cursors: {},
		resources: {
			hero: "hero",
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
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		items: {
			source: {
				...baseItem("source"),
				...(sourceProducer
					? {
							production: production("source"),
						}
					: {}),
				interactions: [
					{
						uid: "lifecycle-interactions",
						on: "apply",
						selector: {
							type: "item",
							itemUid: "target",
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
														itemUid: "result",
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
			target: {
				...baseItem("target"),
				...(targetProducer
					? {
							production: production("target"),
						}
					: {}),
				...(targetDurationMs === undefined
					? {}
					: {
							interval: [
								{
									uid: "phase",
									intervalMs: targetDurationMs,
									type: "sequence",
									outcome: [],
								},
							],
						}),
			},
			child: {
				...baseItem("child"),
				production: production("child"),
			},
			material: baseItem("material"),
			result: {
				...baseItem("result"),
				...(resultDurationMs === undefined
					? {}
					: {
							interval: [
								{
									uid: "phase",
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
				uid: "home",
				title: "home",
				width: 6,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
	});
const boardItem = (
	id: string,
	itemUid: string,
	x: number,
	space = home,
): StateSchema.Type["items"][number] => ({
	id,
	itemUid,
	location: {
		space,
		position: {
			x,
			y: 0,
		},
	},
});
const stateFn = (items: StateSchema.Type["items"]): StateSchema.Type => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: home,
	spaceUidByInstance: {
		[home]: "home",
	},
	items,
	jobs: [],
});
const jobFn = (ownerItemId: string, uid: string) => ({
	id: `job:${ownerItemId}`,
	ownerItemId,
	productionUid: `line:${uid}`,
	durationMs: 1_000,
	remainingMs: 1_000,
});
const attemptInteractionFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
		if (source === undefined || target === undefined)
			return yield* Effect.die(new Error("Expected interaction participants."));
		const attempt = yield* Effect.result(
			applyReceiveItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			}),
		);
		return {
			before,
			attempt,
			after: yield* readRuntimeFx(),
			events: (yield* (yield* CommittedTransitionsFx).read).events,
		};
	});

it("allows a busy Apply source to change Counters and relocate or retire without settling paid work", () => {
	for (const action of [
		"consume",
		"use",
	] as const) {
		const config = createLifecycleConfig({
			action,
			sourceProducer: true,
		});

		config.items.source.counters = [
			{
				uid: "charge",
				initial: 5,
				min: 0,
				max: 10,
			},
		];
		const branch = config.items.source.interactions?.[0]?.dragged;
		if (branch?.type !== "sequence") throw new Error("Expected source Sequence.");
		branch.outcome.unshift({
			type: "counter",
			counterUid: "charge",
			delta: -1,
		});
		const recipe = config.items.source.production?.lines[0];
		if (recipe === undefined) throw new Error("Expected source Production.");
		recipe.outcome = {
			type: "sequence",
			outcome: [
				{
					type: "item",
					subject: "item",
					itemUid: "result",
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
				...boardItem("runtime:source", "source", 0),
				counters: {
					charge: {
						min: 0,
						max: 10,
						value: 5,
					},
				},
			},
			boardItem("runtime:target", "target", 3),
		]);
		state.jobs = [
			jobFn("runtime:source", "source"),
		];
		const result = Effect.runSync(
			attemptInteractionFx().pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(Result.isSuccess(result.attempt)).toBe(true);
		const source = result.after.items.find(({ id }) => id === "runtime:source");
		if (action === "use") {
			expect(source?.counters?.charge?.value).toBe(4);
			expect(source?.location).not.toEqual(result.before.items[0].location);
			expect(result.after.jobs).toEqual(result.before.jobs);
		} else {
			expect(source).toBeUndefined();
			expect(result.after.jobs).toEqual([]);
			expect(result.events).toContainEqual(
				expect.objectContaining({
					type: "job:aborted",
					jobId: "job:runtime:source",
					reason: "owner-removed",
				}),
			);
			expect(result.events).toContainEqual(
				expect.objectContaining({
					type: "item:removed",
					snapshot: expect.objectContaining({
						counters: {
							charge: {
								min: 0,
								max: 10,
								value: 4,
							},
						},
					}),
				}),
			);
		}
		expect(result.events.some(({ type }) => type === "job:completed")).toBe(false);
		expect(
			result.after.items.some(({ item }) => item.uid === "material" || item.uid === "result"),
		).toBe(false);
	}
});

it("destroys a removed source's Inventory work while preserving unrelated paid work", () => {
	const inventory = readSpaceInstanceIdFn({
		spaceUid: "home",
		ownerItemId: "runtime:source",
	});
	const state = stateFn([
		{
			...boardItem("runtime:source", "source", 0),
			inventories: {
				home: inventory,
			},
		},
		boardItem("runtime:target", "target", 1),
		boardItem("runtime:unrelated", "child", 2),
		boardItem("runtime:child", "child", 0, inventory),
	]);
	state.spaceUidByInstance[inventory] = "home";
	state.currentSpace = inventory;
	state.jobs = [
		jobFn("runtime:unrelated", "child"),
		jobFn("runtime:child", "child"),
		jobFn("runtime:source", "source"),
	];
	const result = Effect.runSync(
		attemptInteractionFx().pipe(
			useGameFx({
				config: createLifecycleConfig({
					sourceProducer: true,
				}),
				state,
			}),
		),
	);
	expect(Result.isSuccess(result.attempt)).toBe(true);
	expect(result.after.items.map(({ id }) => id)).toEqual([
		"runtime:target",
		"runtime:unrelated",
	]);
	expect(result.after.jobs).toEqual([
		state.jobs[0],
	]);
	expect(result.after.spaceUidByInstance).toEqual({
		[home]: "home",
	});
	expect(result.after.currentSpace).toBe(home);
});

it("keeps a busy target or retires it through ordinary Remove and Replace cleanup", () => {
	for (const effect of [
		"keep",
		"remove",
		"replace",
	] as const) {
		const state = stateFn([
			boardItem("runtime:source", "source", 0),
			boardItem("runtime:target", "target", 1),
			boardItem("runtime:material", "material", 2),
		]);
		state.jobs = [
			jobFn("runtime:target", "target"),
		];
		const result = Effect.runSync(
			attemptInteractionFx().pipe(
				useGameFx({
					config: createLifecycleConfig({
						effect,
						targetProducer: true,
					}),
					state,
				}),
			),
		);
		expect(Result.isSuccess(result.attempt)).toBe(true);
		if (effect === "keep") {
			expect(result.after.jobs).toEqual(result.before.jobs);
			expect(result.after.items.find(({ id }) => id === "runtime:target")?.item.uid).toBe(
				"target",
			);
		} else {
			expect(result.after.jobs).toEqual([]);
			expect(result.after.items.some(({ id }) => id === "runtime:target")).toBe(false);
		}
		expect(result.after.items.find(({ id }) => id === "runtime:material")).toBe(
			result.before.items.find(({ id }) => id === "runtime:material"),
		);
	}
});

it("preserves a moved source's schedule and Inventory and destroys them on explicit Remove", () => {
	for (const action of [
		"use",
		"consume",
	] as const) {
		const config = createLifecycleConfig({
			action,
			sourceProducer: true,
		});

		config.items.source.interval = [
			{
				uid: "interval",
				intervalMs: 5000,
				type: "sequence",
				outcome: [],
			},
		];
		config.items.source.interval = [
			...(config.items.source.interval ?? []).filter((timer) => timer.uid !== "phase"),
			{
				uid: "phase",
				intervalMs: 10000,
				type: "sequence",
				outcome: [],
			},
		];
		const inventory = readSpaceInstanceIdFn({
			spaceUid: "home",
			ownerItemId: "runtime:source",
		});
		const state = stateFn([
			{
				...boardItem("runtime:source", "source", 0),
				inventories: {
					home: inventory,
				},
				schedule: {
					interval: {
						remainingMs: 3_000,
						pulseSequence: 2,
					},
					phase: {
						remainingMs: 8_000,
						pulseSequence: 2,
					},
				},
			},
			boardItem("runtime:target", "target", 3),
			boardItem("runtime:source:material", "material", 0, inventory),
		]);
		state.spaceUidByInstance[inventory] = "home";
		const result = Effect.runSync(
			attemptInteractionFx().pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(Result.isSuccess(result.attempt)).toBe(true);
		if (action === "use") {
			expect(result.after.items.find(({ id }) => id === "runtime:source")).toMatchObject({
				location: {
					space: home,
					position: {
						x: 2,
						y: 0,
					},
				},
				inventories: {
					home: inventory,
				},
				schedule: result.before.items[0].schedule,
			});
			expect(result.after.items.find(({ id }) => id === "runtime:source:material")).toBe(
				result.before.items[2],
			);
		} else {
			expect(
				result.after.items.some(
					({ id }) => id === "runtime:source" || id === "runtime:source:material",
				),
			).toBe(false);
		}
	}
});

it("initializes replacement state through the canonical runtime-item constructor", () => {
	const config = createLifecycleConfig({
		effect: "replace",
	});

	config.items.target.counters = [
		{
			uid: "old-energy",
			initial: 2,
			min: 0,
			max: 10,
		},
		{
			uid: "coincidental",
			initial: 1,
			min: 0,
			max: 10,
		},
		{
			uid: "removed",
			initial: 4,
			min: 0,
			max: 10,
		},
	];
	config.items.result.counters = [
		{
			uid: "new-energy",
			initial: 2,
			min: 0,
			max: 5,
		},
		{
			uid: "coincidental",
			initial: 3,
			min: 0,
			max: 10,
		},
		{
			uid: "new",
			initial: 7,
			min: 0,
			max: 10,
		},
	];
	const interaction = config.items.source.interactions?.[0];
	if (interaction === undefined) throw new Error("Expected replacement interaction.");
	const replacement = interaction.receiver;
	if (replacement?.type !== "sequence") throw new Error("Expected replacement sequence.");
	interaction.receiver = {
		...replacement,
		outcome: [
			{
				type: "counter",
				counterUid: "coincidental",
				delta: 5,
			},
			...replacement.outcome,
		],
	};
	const state = stateFn([
		boardItem("runtime:source", "source", 0),
		{
			...boardItem("runtime:target", "target", 1),
			counters: {
				"old-energy": {
					min: 0,
					max: 10,
					value: 9,
				},
				coincidental: {
					min: 0,
					max: 10,
					value: 1,
				},
				removed: {
					min: 0,
					max: 10,
					value: 4,
				},
			},
		},
	]);
	const result = Effect.runSync(
		attemptInteractionFx().pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(Result.isSuccess(result.attempt)).toBe(true);
	const replaced = result.after.items.find((item) => item.item.uid === "result");
	expect(result.after.items.some(({ id }) => id === "runtime:target")).toBe(false);
	expect(replaced?.id).not.toBe(result.before.items[1].id);
	expect(replaced?.revision).not.toBe(result.before.items[1].revision);
	expect(replaced?.location).toEqual(result.before.items[1].location);
	expect(replaced?.counters).toEqual({
		"new-energy": {
			min: 0,
			max: 5,
			value: 2,
		},
		coincidental: {
			min: 0,
			max: 10,
			value: 3,
		},
		new: {
			min: 0,
			max: 10,
			value: 7,
		},
	});
});

it("replaces a temporary target and initializes the result's own lifetime", () => {
	const state = stateFn([
		boardItem("runtime:source", "source", 0),
		{
			...boardItem("runtime:target", "target", 1),
			schedule: {
				phase: {
					remainingMs: 123_000,
					pulseSequence: 0,
				},
			},
		},
	]);
	const result = Effect.runSync(
		attemptInteractionFx().pipe(
			useGameFx({
				config: createLifecycleConfig({
					effect: "replace",
					resultDurationMs: 10_000,
					targetDurationMs: 300_000,
				}),
				state,
			}),
		),
	);
	expect(Result.isSuccess(result.attempt)).toBe(true);
	expect(result.after.items.find((item) => item.item.uid === "result")).toMatchObject({
		schedule: {
			phase: {
				remainingMs: 10_000,
				pulseSequence: 0,
			},
		},
	});
});

it("destroys the target's real Inventory contents through both Remove and Replace", () => {
	for (const effect of [
		"replace",
		"remove",
	] as const) {
		const inventory = readSpaceInstanceIdFn({
			spaceUid: "home",
			ownerItemId: "runtime:target",
		});
		const state = stateFn([
			boardItem("runtime:source", "source", 0),
			{
				...boardItem("runtime:target", "target", 1),
				inventories: {
					home: inventory,
				},
			},
			boardItem("runtime:target:material", "material", 0, inventory),
		]);
		state.spaceUidByInstance[inventory] = "home";
		const result = Effect.runSync(
			attemptInteractionFx().pipe(
				useGameFx({
					config: createLifecycleConfig({
						effect,
						targetProducer: true,
					}),
					state,
				}),
			),
		);
		expect(Result.isSuccess(result.attempt)).toBe(true);
		expect(
			result.after.items.some(
				({ id }) => id === "runtime:target" || id === "runtime:target:material",
			),
		).toBe(false);
		expect(result.after.spaceUidByInstance).toEqual({
			[home]: "home",
		});
	}
});
