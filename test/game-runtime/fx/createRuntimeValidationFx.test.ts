import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import * as inventoryChecks from "~/space/fn/checkInventoriesFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { createRuntimeValidationFx } from "~/game-runtime/fx/createRuntimeValidationFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";

import { space, loaded, createRuntimeFn } from "./createRuntimeValidationFx.test/fixture";

const replaceFirstFn = (
	runtime: RuntimeSchema.Type,
	patch: Partial<RuntimeItemSchema.Type>,
): RuntimeSchema.Type => ({
	...runtime,
	items: runtime.items.map((item, index) =>
		index === 0
			? {
					...item,
					...patch,
				}
			: item,
	),
});

it("reuses valid immutable Items but checks each changed Item before admitting a new baseline", () => {
	const parse = vi.spyOn(CounterStateSchema, "safeParse");
	try {
		Effect.runSync(
			Effect.gen(function* () {
				const validation = yield* createRuntimeValidationFx();
				const initial = createRuntimeFn();
				expect(
					(yield* validation.checkFx({
						runtime: initial,
					})).issues,
				).toEqual([]);
				expect(parse).toHaveBeenCalledTimes(3);
				parse.mockClear();
				const changed = replaceFirstFn(initial, {
					counters: {
						energy: {
							value: 3,
							min: 0,
							max: 10,
						},
					},
				});
				expect(
					(yield* validation.checkFx({
						runtime: changed,
						previousRuntime: initial,
					})).issues,
				).toEqual([]);
				expect(parse).toHaveBeenCalledTimes(1);
				parse.mockClear();
				expect(
					(yield* validation.checkFx({
						runtime: {
							...changed,
							time: 721,
						},
						previousRuntime: changed,
					})).issues,
				).toEqual([]);
				expect(parse).not.toHaveBeenCalled();
			}).pipe(Effect.provideService(GameConfigFx, loaded)),
		);
	} finally {
		parse.mockRestore();
	}
});

it("reuses Inventory validity for same-Space movement and Delivery progress while geometry still applies", () => {
	const check = vi.spyOn(inventoryChecks, "checkInventoriesFn");
	try {
		Effect.runSync(
			Effect.gen(function* () {
				const validation = yield* createRuntimeValidationFx();
				const initial = createRuntimeFn();
				expect(
					(yield* validation.checkFx({
						runtime: initial,
					})).issues,
				).toEqual([]);
				check.mockClear();
				const location = {
					scope: "board",
					space,
					position: {
						x: 0,
						y: 1,
					},
				} as const;
				const moved = replaceFirstFn(initial, {
					location,
				});
				expect(
					(yield* validation.checkFx({
						runtime: moved,
						previousRuntime: initial,
					})).issues,
				).toEqual([]);
				expect(check).not.toHaveBeenCalled();
				const deliveryLocation = {
					scope: "delivery",
					phase: "returning",
					generation: 0,
					remainingDurationMs: 100,
					origin: location,
					returnFrom: {
						scope: "board",
						space,
						position: {
							x: 0,
							y: 0,
						},
					},
				} satisfies RuntimeItemSchema.Type["location"];
				const delivery = replaceFirstFn(moved, {
					location: deliveryLocation,
				});
				expect(
					(yield* validation.checkFx({
						runtime: delivery,
						previousRuntime: moved,
					})).issues,
				).toEqual([]);
				expect(check).toHaveBeenCalledTimes(1);
				check.mockClear();
				const advanced = replaceFirstFn(delivery, {
					location: {
						...deliveryLocation,
						remainingDurationMs: 50,
						origin: {
							...location,
							position: {
								x: 1,
								y: 1,
							},
						},
						returnFrom: {
							...deliveryLocation.returnFrom,
							position: {
								x: 2,
								y: 1,
							},
						},
					},
				});
				expect(
					(yield* validation.checkFx({
						runtime: advanced,
						previousRuntime: delivery,
					})).issues,
				).toEqual([]);
				expect(check).not.toHaveBeenCalled();
				expect(
					(yield* checkRuntimeFx({
						runtime: advanced,
					})).issues,
				).toEqual([]);
				const collision = replaceFirstFn(initial, {
					location: initial.items[1].location,
				});
				const full = yield* checkRuntimeFx({
					runtime: collision,
				});
				expect(full.issues).toContainEqual(
					expect.objectContaining({
						type: "location:occupied",
					}),
				);
				expect(
					yield* validation.checkFx({
						runtime: collision,
						previousRuntime: initial,
					}),
				).toEqual(full);
			}).pipe(Effect.provideService(GameConfigFx, loaded)),
		);
	} finally {
		check.mockRestore();
	}
});

it("rechecks Inventory self-containment when a Delivery home lease changes Space", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const validation = yield* createRuntimeValidationFx();
			const owned = readSpaceInstanceIdFn({
				spaceUid: "remote",
				ownerItemId: "a",
			});
			const origin = {
				scope: "board",
				space,
				position: {
					x: 0,
					y: 0,
				},
			} as const;
			const delivery = {
				scope: "delivery",
				phase: "returning",
				generation: 0,
				remainingDurationMs: 100,
				origin,
				returnFrom: {
					...origin,
					space: owned,
				},
			} as const;
			const initial = {
				...replaceFirstFn(createRuntimeFn(), {
					inventories: {
						remote: owned,
					},
					location: delivery,
				}),
				spaceUidByInstance: {
					[space]: "start",
					[owned]: "remote",
				},
			};
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			const candidate = replaceFirstFn(initial, {
				location: {
					...delivery,
					origin: {
						...origin,
						space: owned,
					},
				},
			});
			const full = yield* checkRuntimeFx({
				runtime: candidate,
			});
			expect(full.issues).toContainEqual({
				type: "space:inventory",
				space: owned,
				path: [
					"items",
					0,
					"location",
					"origin",
					"space",
				],
				reason: "self-contained",
				itemId: "a",
			});
			expect(
				yield* validation.checkFx({
					runtime: candidate,
					previousRuntime: initial,
				}),
			).toEqual(full);
		}).pipe(Effect.provideService(GameConfigFx, loaded)),
	);
});

const invalidLocalStates: readonly [
	string,
	Partial<RuntimeItemSchema.Type>,
][] = [
	[
		"Counter",
		{
			counters: {
				energy: {
					value: NaN,
					min: 0,
					max: 10,
				},
			},
		},
	],
	[
		"Reaction",
		{
			reactions: {
				watch: {
					status: "waiting",
					sequence: 0,
				},
			},
		},
	],
	[
		"Schedule",
		{
			schedule: {
				remainingIntervalMs: Infinity,
				pulseSequence: 0,
			},
		},
	],
	[
		"Lock",
		{
			lineSelectionLocks: {
				[readLineSelectionPoolUidFn({
					type: "interval",
				})]: {
					lineUid: "missing",
					unlockConditionUid: "condition:nighttime",
				},
			},
		},
	],
];

it.each(invalidLocalStates)(
	"retains full ordered diagnostics for invalid %s state and never trusts a rejected baseline",
	(_, patch) => {
		Effect.runSync(
			Effect.gen(function* () {
				const validation = yield* createRuntimeValidationFx();
				const initial = createRuntimeFn();
				expect(
					(yield* validation.checkFx({
						runtime: initial,
					})).issues,
				).toEqual([]);
				const invalid = replaceFirstFn(initial, patch);
				const full = yield* checkRuntimeFx({
					runtime: invalid,
				});
				expect(full.issues.length).toBeGreaterThan(0);
				expect(
					yield* validation.checkFx({
						runtime: invalid,
						previousRuntime: initial,
					}),
				).toEqual(full);
				const valid = {
					...initial,
					time: 722,
				};
				expect(
					(yield* validation.checkFx({
						runtime: valid,
						previousRuntime: initial,
					})).issues,
				).toEqual([]);
				// Reusing the rejected Item under a proven predecessor must not inherit a local proof from that failure.
				expect(
					yield* validation.checkFx({
						runtime: {
							...valid,
							items: invalid.items,
						},
						previousRuntime: valid,
					}),
				).toEqual(full);
				const descendant = {
					...invalid,
					items: [
						...invalid.items,
					],
					time: 721,
				};
				expect(
					yield* validation.checkFx({
						runtime: descendant,
						previousRuntime: invalid,
					}),
				).toEqual(full);
				expect(
					(yield* validation.checkFx({
						runtime: {
							...initial,
						},
						previousRuntime: initial,
					})).issues,
				).toEqual([]);
			}).pipe(Effect.provideService(GameConfigFx, loaded)),
		);
	},
);

it("does not trust an unknown baseline or carry admission across Config changes", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const validation = yield* createRuntimeValidationFx();
			const invalid = replaceFirstFn(createRuntimeFn(), invalidLocalStates[0][1]);
			const candidate = {
				...invalid,
				items: [
					...invalid.items,
				],
			};
			expect(
				yield* validation.checkFx({
					runtime: candidate,
					previousRuntime: invalid,
				}),
			).toEqual(
				yield* checkRuntimeFx({
					runtime: candidate,
				}),
			);
			const initial = createRuntimeFn();
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			const otherConfig = {
				...loaded,
				spaces: loaded.spaces.map((definition) => ({
					...definition,
					width: 1,
				})),
			};
			const changed = {
				...initial,
				time: 721,
			};
			const full = yield* checkRuntimeFx({
				runtime: changed,
			}).pipe(Effect.provideService(GameConfigFx, otherConfig));
			expect(full.issues).toContainEqual(
				expect.objectContaining({
					type: "location:unavailable",
					itemId: "b",
				}),
			);
			expect(
				yield* validation
					.checkFx({
						runtime: changed,
						previousRuntime: initial,
					})
					.pipe(Effect.provideService(GameConfigFx, otherConfig)),
			).toEqual(full);
		}).pipe(Effect.provideService(GameConfigFx, loaded)),
	);
});

it("rechecks cross-Item geometry, ownership, registry, navigation and Space state in full issue order", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const validation = yield* createRuntimeValidationFx();
			const initial = createRuntimeFn();
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			const [first, second] = initial.items;
			const candidates: RuntimeSchema.Type[] = [
				replaceFirstFn(initial, {
					location: {
						scope: "board",
						space: "missing",
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
				replaceFirstFn(initial, {
					location: second.location,
				}),
				replaceFirstFn(initial, {
					location: {
						scope: "input",
						ownerItemId: first.id,
						executionUid: "missing",
						inputIndex: 0,
					},
				}),
				{
					...initial,
					spaceUidByInstance: {
						[space]: "missing",
					},
				},
				{
					...initial,
					currentSpace: "missing",
				},
				{
					...initial,
					previousSpace: "missing",
				},
				{
					...initial,
					items: [
						...initial.items,
						first,
						second,
					],
				},
				{
					...initial,
					defaultProductionByOwnerItemId: {
						[first.id]: "missing",
					},
				},
				{
					...initial,
					spaceExecutionByInstance: {
						[space]: {
							generation: "generation:start",
							schedule: {
								remainingIntervalMs: Infinity,
							},
						},
					},
				},
				{
					...initial,
					spaceExecutionByInstance: {},
				},
				replaceFirstFn(initial, {
					inventories: {
						remote: "missing",
					},
				}),
				replaceFirstFn(initial, {
					location: {
						scope: "delivery",
						phase: "returning",
						generation: 0,
						remainingDurationMs: 100,
						origin: {
							scope: "board",
							space,
							position: {
								x: 0,
								y: 0,
							},
						},
						returnFrom: {
							scope: "board",
							space: "missing",
							position: {
								x: 0,
								y: 0,
							},
						},
					},
				}),
			];
			for (const candidate of candidates) {
				const full = yield* checkRuntimeFx({
					runtime: candidate,
				});
				expect(full.issues.length).toBeGreaterThan(0);
				expect(
					yield* validation.checkFx({
						runtime: candidate,
						previousRuntime: initial,
					}),
				).toEqual(full);
			}
			const reordered = {
				...initial,
				items: [
					...initial.items,
				].reverse(),
			};
			expect(
				yield* validation.checkFx({
					runtime: reordered,
					previousRuntime: initial,
				}),
			).toEqual(
				yield* checkRuntimeFx({
					runtime: reordered,
				}),
			);
		}).pipe(Effect.provideService(GameConfigFx, loaded)),
	);
});

it("rechecks both reference Spaces of a returning Delivery independently", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const validation = yield* createRuntimeValidationFx();
			const location = {
				scope: "delivery",
				phase: "returning",
				generation: 0,
				remainingDurationMs: 100,
				origin: {
					scope: "board",
					space,
					position: {
						x: 0,
						y: 0,
					},
				},
				returnFrom: {
					scope: "board",
					space,
					position: {
						x: 1,
						y: 0,
					},
				},
			} satisfies RuntimeItemSchema.Type["location"];
			const initial = replaceFirstFn(createRuntimeFn(), {
				location,
			});
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			for (const reference of [
				"origin",
				"returnFrom",
			] as const) {
				const candidate = replaceFirstFn(initial, {
					location: {
						...location,
						[reference]: {
							...location[reference],
							space: "missing",
						},
					},
				});
				const full = yield* checkRuntimeFx({
					runtime: candidate,
				});
				expect(full.issues).toContainEqual(
					expect.objectContaining({
						type: "space:inventory",
						space: "missing",
					}),
				);
				expect(
					yield* validation.checkFx({
						runtime: candidate,
						previousRuntime: initial,
					}),
				).toEqual(full);
			}
		}).pipe(Effect.provideService(GameConfigFx, loaded)),
	);
});

it("rechecks changed Job ownership with an identical Item array and retains consumed-material diagnostics", () => {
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
			const initial = yield* readRuntimeFx();
			const validation = yield* createRuntimeValidationFx();
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			const candidates: RuntimeSchema.Type[] = [
				{
					...initial,
					jobs: initial.jobs.map((job) => ({
						...job,
						ownerItemId: "runtime:tool",
					})),
				},
				{
					...initial,
					jobQueue: [
						{
							id: "nested",
							ownerItemId: "runtime:water",
							executionUid: "missing",
						},
					],
				},
			];
			const full = yield* checkRuntimeFx({
				runtime: candidates[0],
			});
			expect(full.issues).toContainEqual({
				type: "item:ownership-cycle",
				itemIds: [
					"runtime:tool",
				],
			});
			for (const candidate of candidates) {
				expect(candidate.items).toBe(initial.items);
				const result = yield* checkRuntimeFx({
					runtime: candidate,
				});
				expect(result.issues.length).toBeGreaterThan(0);
				expect(
					yield* validation.checkFx({
						runtime: candidate,
						previousRuntime: initial,
					}),
				).toEqual(result);
			}
		}).pipe(
			useGameFx({
				config: createJobTestConfig(),
			}),
		),
	);
});

it("shares admission evidence with commits and rejects a changed local state without publication or save changes", () => {
	const parse = vi.spyOn(CounterStateSchema, "safeParse");
	try {
		Effect.runSync(
			Effect.gen(function* () {
				const transitions = yield* CommittedTransitionsFx;
				const initial = yield* transitions.read;
				expect(parse).toHaveBeenCalledTimes(3);
				parse.mockClear();
				yield* modifyRuntimeFx((runtime) =>
					Effect.succeed([
						undefined,
						{
							...runtime,
							time: 721,
						},
					] as const),
				);
				expect(parse).not.toHaveBeenCalled();
				const before = yield* transitions.read;
				expect(before.sequence).toBe(initial.sequence + 1);
				const state = fromRuntimeFn({
					runtime: before.runtime,
				});
				const rejected = yield* modifyRuntimeFx((runtime) =>
					Effect.succeed([
						undefined,
						replaceFirstFn(runtime, invalidLocalStates[0][1]),
					] as const),
				).pipe(Effect.result);
				expect(Result.isFailure(rejected)).toBe(true);
				if (Result.isFailure(rejected))
					expect(rejected.failure).toMatchObject({
						_tag: "RuntimeInvalidError",
						result: {
							issues: [
								{
									type: "item:counter",
									itemId: "a",
									counterUid: "energy",
									reason: "invalid",
								},
							],
						},
					});
				expect(yield* transitions.read).toBe(before);
				expect(
					fromRuntimeFn({
						runtime: (yield* transitions.read).runtime,
					}),
				).toEqual(state);
			}).pipe(
				Effect.provide(
					GameRuntimeLayerFx({
						config: loaded,
						initialRuntime: createRuntimeFn(),
					}),
				),
			),
		);
	} finally {
		parse.mockRestore();
	}
});
