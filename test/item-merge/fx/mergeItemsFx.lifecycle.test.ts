import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Option, Result } from "effect";
import { match } from "ts-pattern";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { settleItemDeliveryFx } from "~test/support/settleItemDeliveryFx";
import { applyMergeRuntimeFx } from "~/item-merge/fx/applyMergeRuntimeFx";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

const baseItem = ({ id }: { id: string }) => ({
	...constantConditions,
	ui: "simple-production",
	trigger: "open",
	uid: id,
	progress: "default",

	title: id,
	description: id,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const producerItem = ({
	id,
	merge,
	selectorItemId = "material",
}: {
	id: string;
	merge?: [
		MergeSchema.Type,
		...MergeSchema.Type[],
	];
	selectorItemId?: string;
}) => ({
	...baseItem({
		id,
	}),
	merge,
	lines: [
		{
			...constantLineConditions,
			uid: `line:${id}`,
			title: `line:${id}`,
			description: `line:${id}`,
			input: [
				{
					type: "materials" as const,
					query: {
						distance: "far" as const,
						selector: {
							type: "item" as const,
							itemUid: selectorItemId,
						},
					},
					quantity: {
						min: 1,
						max: 1,
					},
					mode: "reserve" as const,
				},
			],
		},
	],
	production: {
		maxQueueSize: 2,
		lines: [
			{
				uid: `line:${id}`,
				lineUid: `line:${id}`,
				runtimeMs: 1_000,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	},
});

const createLifecycleConfig = ({
	action = "consume",
	effect = "keep",
	sourceProducer = false,
	targetProducer = false,
	resultDurationMs,
	sourceInputItemId = "material",
	targetDurationMs,
	ownerInputItemId = "material",
}: {
	action?: "consume" | "use";
	effect?: "keep" | "remove" | "replace";
	resultDurationMs?: number;
	sourceInputItemId?: string;
	sourceProducer?: boolean;
	targetDurationMs?: number;
	targetProducer?: boolean;
	ownerInputItemId?: string;
} = {}) => {
	const targetSelector = {
		type: "item" as const,
		itemUid: "target",
	};
	const merge: MergeSchema.Type = {
		uid: "lifecycle-merge",
		on: "dragged",
		first: action === "consume" ? "dragged" : "target",
		target: targetSelector,
		dragged: [
			{
				lineUid: "lifecycle-dragged",
				weight: 1,
			},
		],
		...(effect === "keep"
			? {}
			: {
					receiver: [
						{
							lineUid: "lifecycle-target",
							weight: 1,
						},
					],
				}),
	};
	const source = ItemSchema.parse(
		sourceProducer
			? producerItem({
					id: "source",
					merge: [
						merge,
					],
					selectorItemId: sourceInputItemId,
				})
			: {
					...baseItem({
						id: "source",
					}),
					merge: [
						merge,
					],
					lines: [],
				},
	);

	source.lines.push(
		LineSchema.parse({
			...constantLineConditions,
			uid: "lifecycle-dragged",
			title: "Dragged Item",
			input: [],
			outcome: [
				{
					weight: 1,
					...constantLineConditions,
					roll: [
						{
							type: "guaranteed",
							outcome: [
								action === "consume"
									? {
											type: "remove",
											...constantLineConditions,
										}
									: {
											type: "item",
											subject: "self",
											placement: "drop",
											...constantLineConditions,
										},
							],
						},
					],
				},
			],
		}),
	);
	if (effect !== "keep")
		source.lines.push(
			LineSchema.parse({
				...constantLineConditions,
				uid: "lifecycle-target",
				title: "Target Item",
				input: [],
				outcome: [
					{
						weight: 1,
						...constantLineConditions,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									effect === "replace"
										? {
												type: "replace",
												itemUid: "result",
												...constantLineConditions,
											}
										: {
												type: "remove",
												...constantLineConditions,
											},
								],
							},
						],
					},
				],
			}),
		);

	const target = match({
		targetProducer,
		targetDurationMs,
	})
		.with(
			{
				targetProducer: true,
			},
			() =>
				producerItem({
					id: "target",
				}),
		)
		.with(
			{
				targetDurationMs: undefined,
			},
			() => ({
				...baseItem({
					id: "target",
				}),
				lines: [],
			}),
		)
		.otherwise(({ targetDurationMs: durationMs }) => ({
			...baseItem({
				id: "target",
			}),
			lifetime: {
				durationMs,
				lines: [],
			},
		}));

	return GameConfigSchema.parse({
		materials: [
			"source",
			"target",
			"child",
			"result",
			"material",
			"owner",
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
			id: "game:merge-lifecycle",
			title: "Merge lifecycle",
			board: {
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
			source,
			target,
			child: producerItem({
				id: "child",
			}),
			result:
				resultDurationMs === undefined
					? {
							...baseItem({
								id: "result",
							}),
							lines: [],
						}
					: {
							...baseItem({
								id: "result",
							}),
							lifetime: {
								durationMs: resultDurationMs,
								lines: [],
							},
						},
			material: {
				...constantConditions,
				...baseItem({
					id: "material",
				}),
				lines: [],
			},
			owner: producerItem({
				id: "owner",
				selectorItemId: ownerInputItemId,
			}),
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
};

const boardItem = (id: "source" | "target" | "owner" | "material", x: number) => ({
	id: `runtime:${id}`,
	itemUid: id,
	location: {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x,
			y: 0,
		},
	},
});

const attemptMergeFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
		if (source === undefined || target === undefined) {
			return yield* Effect.die(new Error("Expected merge participants."));
		}
		const attempt = yield* Effect.result(
			mergeItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			}),
		);
		return {
			after: yield* readRuntimeFx(),
			attempt,
			before,
		};
	});

describe("mergeItemsFx participant lifecycle", () => {
	for (const scope of [
		"input",
		"job",
		"reserved",
	] as const) {
		for (const participant of [
			"source",
			"target",
		] as const) {
			it(`rejects a ${scope}-scoped ${participant}`, () => {
				const participantLocation =
					scope === "input"
						? {
								scope: "input" as const,
								ownerItemId: "runtime:owner",
								executionUid: readItemLineUseUidFn({
									type: "production",
									uid: "line:owner",
								}),
								inputIndex: 0,
							}
						: {
								scope,
								jobId: "job:owner",
								inputIndex: 0,
							};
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
						participant === "source"
							? {
									...boardItem("source", 0),
									location: participantLocation,
								}
							: boardItem("source", 0),
						participant === "target"
							? {
									...boardItem("target", 1),
									location: participantLocation,
								}
							: boardItem("target", 1),
						boardItem("owner", 2),
					],
					jobQueue: [],
					jobs:
						scope === "job" || scope === "reserved"
							? [
									{
										id: "job:owner",
										ownerItemId: "runtime:owner",
										lineUid: "line:owner",
										executionUid: readItemLineUseUidFn({
											type: "production",
											uid: "line:owner",
										}),
										durationMs: 1_000,
										remainingMs: 1_000,
									},
								]
							: [],
				} satisfies StateSchema.Type;
				const config = createLifecycleConfig({
					ownerInputItemId: participant,
				});
				if (scope === "job") {
					const input = config.items.owner.lines[0].input[0];
					if (input.type !== "materials")
						throw new Error("Expected Material fixture input.");
					input.mode = "consume";
				}
				const result = Effect.runSync(
					attemptMergeFx().pipe(
						useGameFx({
							config,
							state,
						}),
					),
				);

				expect(Result.isFailure(result.attempt)).toBe(true);
				if (Result.isFailure(result.attempt)) {
					expect(result.attempt.failure._tag).toBe(
						participant === "source" ? "ItemNotOnGridError" : "ItemNotOnBoardError",
					);
				}
				expect(result.after).toEqual(result.before);
			});
		}
	}

	it("rejects active or queued work on a merge source", () => {
		for (const mode of [
			"active",
			"queued",
		] as const) {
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
					boardItem("source", 0),
					boardItem("target", 1),
					...(mode === "active"
						? [
								{
									...boardItem("material", 2),
									location: {
										scope: "reserved" as const,
										jobId: "job:source",
										inputIndex: 0,
									},
								},
							]
						: []),
				],
				jobs:
					mode === "active"
						? [
								{
									id: "job:source",
									ownerItemId: "runtime:source",
									lineUid: "line:source",
									executionUid: readItemLineUseUidFn({
										type: "production",
										uid: "line:source",
									}),
									durationMs: 1_000,
									remainingMs: 1_000,
								},
							]
						: [],
				jobQueue:
					mode === "queued"
						? [
								{
									id: "request:source",
									ownerItemId: "runtime:source",
									executionUid: readItemLineUseUidFn({
										type: "production",
										uid: "line:source",
									}),
								},
							]
						: [],
			} satisfies StateSchema.Type;
			for (const action of [
				"consume",
				"use",
			] as const) {
				const result = Effect.runSync(
					attemptMergeFx().pipe(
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
				if (Result.isFailure(result.attempt)) {
					expect(result.attempt.failure).toMatchObject({
						_tag: "JobOwnerBusyError",
						ownerItemId: "runtime:source",
					});
				}
				expect(result.after).toEqual(result.before);
			}
		}
	});

	it("preserves runtime when a consumed source's buffered child owns queued work", () => {
		const config = createLifecycleConfig({
			sourceInputItemId: "child",
			sourceProducer: true,
		});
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
				boardItem("source", 0),
				boardItem("target", 1),
				{
					id: "runtime:unrelated",
					itemUid: "child",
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
				},
				{
					id: "runtime:child",
					itemUid: "child",
					location: {
						inputIndex: 0,
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:source",
						}),
						ownerItemId: "runtime:source",
						scope: "input",
					},
				},
			],
			jobQueue: [],
			jobs: [],
		} satisfies StateSchema.Type;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const canonical = yield* readRuntimeFx();
				const runtimeSource = canonical.items.find((item) => item.id === "runtime:source");
				const runtimeTarget = canonical.items.find((item) => item.id === "runtime:target");
				if (runtimeSource === undefined || runtimeTarget === undefined) {
					return yield* Effect.die(new Error("Expected merge participants."));
				}
				const source = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeSource));
				const target = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeTarget));
				const rule = source?.item.merge?.[0];
				if (source === undefined || target === undefined || rule === undefined) {
					return yield* Effect.die(new Error("Expected Board merge participants."));
				}
				const runtime = {
					...canonical,
					jobQueue: [
						{
							id: "request:unrelated",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "line:child",
							}),
							ownerItemId: "runtime:unrelated",
						},
						{
							id: "request:child",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "line:child",
							}),
							ownerItemId: "runtime:child",
						},
					],
				};
				const before = structuredClone(runtime);
				const attempt = yield* Effect.result(
					applyMergeRuntimeFx({
						rule,
						ruleIndex: 0,
						runtime,
						source,
						target,
					}),
				);
				return {
					attempt,
					before,
					runtime,
				};
			}).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt)) {
			expect(result.attempt.failure).toMatchObject({
				_tag: "JobOwnerBusyError",
				ownerItemId: "runtime:child",
				requestIds: [
					"request:child",
				],
			});
		}
		expect(result.runtime).toEqual(result.before);
	});

	it("keeps a busy target, removes it with Job cleanup, and rejects Replace", () => {
		for (const effect of [
			"keep",
			"remove",
			"replace",
		] as const) {
			const config = createLifecycleConfig({
				effect,
				targetProducer: true,
			});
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
					boardItem("source", 0),
					boardItem("target", 1),
					{
						...boardItem("material", 2),
						location: {
							scope: "reserved",
							jobId: "job:target",
							inputIndex: 0,
						},
					},
				],
				jobQueue: [],
				jobs: [
					{
						id: "job:target",
						ownerItemId: "runtime:target",
						lineUid: "line:target",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:target",
						}),
						durationMs: 1_000,
						remainingMs: 1_000,
					},
				],
			} satisfies StateSchema.Type;
			const result = Effect.runSync(
				attemptMergeFx().pipe(
					useGameFx({
						config,
						state,
					}),
				),
			);

			if (effect === "keep") {
				expect(Result.isSuccess(result.attempt)).toBe(true);
				expect(result.after.jobs).toEqual(result.before.jobs);
				expect(
					result.after.items.find((item) => item.id === "runtime:target")?.item.uid,
				).toBe("target");
			} else if (effect === "remove") {
				expect(Result.isSuccess(result.attempt)).toBe(true);
				expect(result.after.jobs).toEqual([]);
				expect(result.after.items.some(({ id }) => id === "runtime:target")).toBe(false);
				expect(
					result.after.items.find(({ id }) => id === "runtime:material")?.location.scope,
				).toBe("board");
			} else {
				expect(Result.isFailure(result.attempt)).toBe(true);
				if (Result.isFailure(result.attempt)) {
					expect(result.attempt.failure._tag).toBe("JobOwnerBusyError");
				}
				expect(result.after).toEqual(result.before);
			}
		}
	});

	it("preserves a moved source and releases its buffered input on explicit Remove", () => {
		for (const action of [
			"use",
			"consume",
		] as const) {
			const base = createLifecycleConfig({
				action,
				sourceProducer: true,
			});
			const config = GameConfigSchema.parse({
				...base,
				items: {
					...base.items,
					source: {
						...constantConditions,
						...base.items.source,
						interval: {
							intervalMs: 5_000,
							lines: [],
						},
						lifetime: {
							durationMs: 10_000,
							lines: [],
						},
					},
				},
			});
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
						...boardItem("source", 0),

						schedule: {
							pulseSequence: 2,
							remainingIntervalMs: 3_000,
							remainingDurationMs: 8_000,
						},
					},
					boardItem("target", 3),
					{
						id: "runtime:source:material",
						itemUid: "material",
						location: {
							scope: "input",
							ownerItemId: "runtime:source",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "line:source",
							}),
							inputIndex: 0,
						},
					},
				],
				jobQueue: [],
				jobs: [],
				defaultProductionByOwnerItemId: {
					"runtime:source": "line:source",
				},
			} satisfies StateSchema.Type;
			const result = Effect.runSync(
				attemptMergeFx().pipe(
					useGameFx({
						config,
						state,
					}),
				),
			);

			if (action === "use") {
				expect(Result.isSuccess(result.attempt)).toBe(true);
				expect(
					result.after.items.find((item) => item.id === "runtime:source"),
				).toMatchObject({
					location: {
						scope: "board",
						position: {
							x: 2,
							y: 0,
						},
					},

					schedule: result.before.items.find((item) => item.id === "runtime:source")
						?.schedule,
				});
				expect(
					result.after.items.find((item) => item.id === "runtime:source:material")
						?.location,
				).toEqual({
					scope: "input",
					ownerItemId: "runtime:source",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:source",
					}),
					inputIndex: 0,
				});
				expect(result.after.defaultProductionByOwnerItemId).toEqual({
					"runtime:source": "line:source",
				});
			} else {
				expect(Result.isSuccess(result.attempt)).toBe(true);
				expect(result.after.items.some((item) => item.id === "runtime:source")).toBe(false);
				expect(
					result.after.items.find((item) => item.id === "runtime:source:material")
						?.location.scope,
				).toBe("board");
				expect(result.after.defaultProductionByOwnerItemId).toEqual({});
			}
		}
	});

	it("settles an outbound delivery into a source moved by player use", () => {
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
				boardItem("source", 0),
				boardItem("target", 3),
				{
					id: "runtime:source:delivery",
					itemUid: "material",
					location: {
						scope: "delivery" as const,
						phase: "outbound" as const,
						generation: 0,
						origin: boardItem("source", 5).location,
						remainingDurationMs: 100,
						target: {
							kind: "line-input" as const,
							ownerItemId: "runtime:source",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "line:source",
							}),
							inputIndex: 0,
						},
					},
				},
			],
			jobQueue: [],
			jobs: [],
		} satisfies StateSchema.Type;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const merge = yield* attemptMergeFx();
				const settlement = yield* settleItemDeliveryFx({
					itemId: "runtime:source:delivery",
					generation: 0,
				});
				return {
					merge,
					settlement,
					afterSettlement: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createLifecycleConfig({
						action: "use",
						sourceProducer: true,
					}),
					state,
				}),
			),
		);

		expect(Result.isSuccess(result.merge.attempt)).toBe(true);
		expect(
			result.merge.after.items.find((item) => item.id === "runtime:source")?.location,
		).toMatchObject({
			position: {
				x: 2,
				y: 0,
			},
		});
		expect(
			result.merge.after.items.find((item) => item.id === "runtime:source:delivery")
				?.location,
		).toEqual(state.items[2]?.location);
		expect(result.settlement).toMatchObject({
			status: "stored",
		});
		expect(
			result.afterSettlement.items.find((item) => item.id === "runtime:source:delivery")
				?.location,
		).toEqual({
			scope: "input",
			ownerItemId: "runtime:source",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:source",
			}),
			inputIndex: 0,
		});
	});

	it("initializes replacement state through the canonical runtime-item constructor", () => {
		const config = createLifecycleConfig({
			effect: "replace",
		});
		config.items.target.counters = [
			{
				uid: "old-energy",
				name: "energy",
				title: "Energy",
				initial: 2,
				min: 0,
				max: 10,
			},
			{
				uid: "coincidental",
				name: "heat",
				title: "Heat",
				initial: 1,
				min: 0,
				max: 10,
			},
			{
				uid: "removed",
				name: "removed",
				title: "Removed",
				initial: 4,
				min: 0,
				max: 10,
			},
		];
		config.items.result.counters = [
			{
				uid: "new-energy",
				name: "energy",
				title: "Renamed player label",
				initial: 2,
				min: 0,
				max: 5,
			},
			{
				uid: "coincidental",
				name: "luck",
				title: "Luck",
				initial: 3,
				min: 0,
				max: 10,
			},
			{
				uid: "new",
				name: "new",
				title: "New",
				initial: 7,
				min: 0,
				max: 10,
			},
		];
		config.items.source.ruleSets = structuredClone(constantConditions.ruleSets);
		config.items.source.conditions = structuredClone(constantConditions.conditions);
		const merge = config.items.source.merge?.[0];
		if (merge === undefined) throw new Error("Expected the replacement merge.");
		config.items.source.lines.find(({ uid }) => uid === "lifecycle-dragged")!.outcome = [
			{
				weight: 1,
				...constantOutcomeConditions,
				roll: [
					{
						type: "guaranteed",
						outcome: [
							{
								type: "counter",
								counterUid: "coincidental",
								operation: "add",
								amount: 5,
								target: {
									type: "query",
									query: {
										selector: {
											type: "item",
											itemUid: "target",
										},
										distance: "any",
									},
								},
								...constantOutcomeConditions,
							},
						],
					},
				],
			},
		];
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
				boardItem("source", 0),
				{
					...boardItem("target", 1),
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
			],
			jobQueue: [],
			jobs: [],
		} satisfies StateSchema.Type;
		const result = Effect.runSync(
			attemptMergeFx().pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);

		expect(result.attempt).toMatchObject({
			_tag: "Success",
		});
		const beforeTarget = result.before.items.find((item) => item.id === "runtime:target");
		const replaced = result.after.items.find((item) => item.id === "runtime:target");
		expect(replaced).toMatchObject({
			id: "runtime:target",
			item: {
				uid: "result",
			},
			location: beforeTarget?.location,
		});
		expect(replaced?.revision).not.toBe(beforeTarget?.revision);
		expect(replaced?.counters).toEqual({
			"new-energy": {
				min: 0,
				max: 5,
				value: 5,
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
		const config = createLifecycleConfig({
			effect: "replace",
			resultDurationMs: 10_000,
			targetDurationMs: 300_000,
		});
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
				boardItem("source", 0),
				{
					...boardItem("target", 1),
					schedule: {
						remainingDurationMs: 123_000,
					},
				},
			],
			jobQueue: [],
			jobs: [],
		} satisfies StateSchema.Type;
		const result = Effect.runSync(
			attemptMergeFx().pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);

		expect(Result.isSuccess(result.attempt)).toBe(true);
		expect(result.after.items.find((item) => item.id === "runtime:target")).toMatchObject({
			item: {
				uid: "result",
			},
			schedule: {
				remainingDurationMs: 10_000,
			},
		});
	});

	it("rejects replacing stateful targets but remove releases buffered inputs", () => {
		for (const effect of [
			"replace",
			"remove",
		] as const) {
			const config = createLifecycleConfig({
				effect,
				targetProducer: true,
			});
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
					boardItem("source", 0),
					boardItem("target", 1),
					{
						id: "runtime:target:material",
						itemUid: "material",
						location: {
							scope: "input",
							ownerItemId: "runtime:target",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "line:target",
							}),
							inputIndex: 0,
						},
					},
				],
				jobQueue: [],
				jobs: [],
			} satisfies StateSchema.Type;
			const result = Effect.runSync(
				attemptMergeFx().pipe(
					useGameFx({
						config,
						state,
					}),
				),
			);

			if (effect === "replace") {
				expect(Result.isFailure(result.attempt)).toBe(true);
				if (Result.isFailure(result.attempt)) {
					expect(result.attempt.failure._tag).toBe("ItemStatefulError");
				}
				expect(result.after).toEqual(result.before);
			} else {
				expect(Result.isSuccess(result.attempt)).toBe(true);
				expect(result.after.items.some((item) => item.id === "runtime:target")).toBe(false);
				const released = result.after.items.find(
					(item) => item.id === "runtime:target:material",
				);
				expect(released).toMatchObject({
					location: {
						scope: "board",
					},
				});
			}
		}
	});
});
