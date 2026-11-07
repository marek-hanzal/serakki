import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
const baseItem = (uid: string) => ({
	...timeConditions,
	ui: "simple-production" as const,
	trigger: "open" as const,
	uid,
	progress: "default" as const,
	title: uid,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${uid}`,
	},
});
const production = (uid: string) => ({
	maxQueueSize: 2,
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
			runtimeMs: {
				base: 1_000,
			},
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
					frames: [],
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
						dragged: [
							{
								uid: "lifecycle-dragged",
								title: "Dragged Item",
								input: [],
								weight: 1,
								outcome: {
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
							},
						],
						...(effect === "keep"
							? {}
							: {
									receiver: [
										{
											uid: "lifecycle-target",
											title: "Target Item",
											input: [],
											weight: 1,
											outcome: {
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
										},
									],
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
							lifetime: {
								durationMs: targetDurationMs,
								lines: [],
							},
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
							lifetime: {
								durationMs: resultDurationMs,
								lines: [],
							},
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
		scope: "board",
		space,
		position: {
			x,
			y: 0,
		},
	},
});
const stateFn = (items: StateSchema.Type["items"]): StateSchema.Type => ({
	cheats: {
		enabled: false,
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
	jobQueue: [],
});
const requestFn = (ownerItemId: string, uid: string) => ({
	id: `request:${ownerItemId}`,
	ownerItemId,
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: `line:${uid}`,
	}),
});
const jobFn = (ownerItemId: string, uid: string) => ({
	id: `job:${ownerItemId}`,
	ownerItemId,
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: `line:${uid}`,
	}),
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
		};
	});

it("rejects active or queued work on an interaction source", () => {
	for (const mode of [
		"active",
		"queued",
	] as const)
		for (const action of [
			"consume",
			"use",
		] as const) {
			const state = stateFn([
				boardItem("runtime:source", "source", 0),
				boardItem("runtime:target", "target", 1),
			]);
			if (mode === "active")
				state.jobs = [
					jobFn("runtime:source", "source"),
				];
			else
				state.jobQueue = [
					requestFn("runtime:source", "source"),
				];
			const result = Effect.runSync(
				attemptInteractionFx().pipe(
					useGameFx({
						config: createLifecycleConfig({
							action,
							sourceProducer: true,
						}),
						state,
					}),
				),
			);
			expect(Result.isFailure(result.attempt)).toBe(true);
			if (Result.isFailure(result.attempt))
				expect(result.attempt.failure).toMatchObject({
					_tag: "JobOwnerBusyError",
					ownerItemId: "runtime:source",
				});
			expect(result.after).toEqual(result.before);
		}
});

it("destroys a removed source's Inventory work while preserving unrelated queued work", () => {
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
	state.jobQueue = [
		requestFn("runtime:unrelated", "child"),
		requestFn("runtime:child", "child"),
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
	expect(result.after.jobQueue).toEqual([
		state.jobQueue[0],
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
		config.items.source.interval = {
			intervalMs: 5_000,
			lines: [],
		};
		config.items.source.lifetime = {
			durationMs: 10_000,
			lines: [],
		};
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
					pulseSequence: 2,
					remainingIntervalMs: 3_000,
					remainingDurationMs: 8_000,
				},
			},
			boardItem("runtime:target", "target", 3),
			boardItem("runtime:source:material", "material", 0, inventory),
		]);
		state.spaceUidByInstance[inventory] = "home";
		state.defaultProductionByOwnerItemId = {
			"runtime:source": "line:source",
		};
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
			expect(result.after.defaultProductionByOwnerItemId).toEqual(
				state.defaultProductionByOwnerItemId,
			);
		} else {
			expect(
				result.after.items.some(
					({ id }) => id === "runtime:source" || id === "runtime:source:material",
				),
			).toBe(false);
			expect(result.after.defaultProductionByOwnerItemId).toEqual({});
			expect(result.after.spaceUidByInstance).toEqual({
				[home]: "home",
			});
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
			title: "Energy",
			initial: 2,
			min: 0,
			max: 10,
		},
		{
			uid: "coincidental",
			title: "Heat",
			initial: 1,
			min: 0,
			max: 10,
		},
		{
			uid: "removed",
			title: "Removed",
			initial: 4,
			min: 0,
			max: 10,
		},
	];
	config.items.result.counters = [
		{
			uid: "new-energy",
			title: "Renamed player label",
			initial: 2,
			min: 0,
			max: 5,
		},
		{
			uid: "coincidental",
			title: "Luck",
			initial: 3,
			min: 0,
			max: 10,
		},
		{
			uid: "new",
			title: "New",
			initial: 7,
			min: 0,
			max: 10,
		},
	];
	const interaction = config.items.source.interactions?.[0];
	if (interaction === undefined) throw new Error("Expected replacement interaction.");
	readInteractionLinesFn(interaction.dragged)[0].outcome = {
		type: "sequence",
		outcome: [
			{
				type: "counter",
				counterUid: "coincidental",
				delta: 5,
				target: {
					type: "query",
					itemUid: "target",
					distance: "any",
				},
			},
		],
	};
	const state = stateFn([
		boardItem("runtime:source", "source", 0),
		{
			...boardItem("runtime:target", "target", 1),
			counters: {
				"old-energy": {
					value: 9,
				},
				coincidental: {
					value: 1,
				},
				removed: {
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
			value: 2,
		},
		coincidental: {
			value: 3,
		},
		new: {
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
				remainingDurationMs: 123_000,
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
			remainingDurationMs: 10_000,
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
