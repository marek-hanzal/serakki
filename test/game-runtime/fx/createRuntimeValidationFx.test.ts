import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { createRuntimeValidationFx } from "~/game-runtime/fx/createRuntimeValidationFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import {
	createJobTestConfig,
	prepareJobLineFx,
	JobTestUids,
} from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";

import { StartTestUids } from "~test/game-start/support/startTestConfig";
import {
	space,
	loaded,
	createRuntimeFn,
	ValidationUids,
	ValidationIds,
} from "./createRuntimeValidationFx.test/fixture";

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

it("admits same-Space movement while rejecting occupied geometry", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const validation = yield* createRuntimeValidationFx();
			const initial = createRuntimeFn();
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			const location = {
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
});

it("rechecks Inventory self-containment when a Board owner changes Space", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const validation = yield* createRuntimeValidationFx();
			const owned = ValidationIds.ownedSpace;
			const origin = {
				space,
				position: {
					x: 0,
					y: 0,
				},
			} as const;
			const initial = {
				...replaceFirstFn(createRuntimeFn(), {
					location: origin,
				}),
				spaces: [
					...createRuntimeFn().spaces,
					{
						id: owned,
						ownerId: ValidationIds.first,
						creatingDef: StartTestUids.remote,
						activeDef: StartTestUids.remote,
					},
				],
			};
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			const candidate = replaceFirstFn(initial, {
				location: {
					...origin,
					space: owned,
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
					"space",
				],
				reason: "self-contained",
				itemId: ValidationIds.first,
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
				[ValidationUids.energy]: {
					min: 0,
					max: 10,
					value: 11,
				},
			},
		},
	],
	[
		"Schedule",
		{
			schedule: {
				[ValidationUids.interval]: {
					remainingMs: Infinity,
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
			const initial = {
				...createRuntimeFn(),
				atmosphereBySpace: {
					[space]: {
						atmosphereUid: loaded.atmospheres[0].uid,
					},
				},
			};
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			const otherConfig = {
				...loaded,
				atmospheres: [],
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
			expect(full.issues).toContainEqual({
				type: "atmosphere:state",
				space,
			});
			expect(full.issues).toContainEqual(
				expect.objectContaining({
					type: "location:unavailable",
					itemId: ValidationIds.second,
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
			const initial = {
				...createRuntimeFn(),
				atmosphereBySpace: {
					[space]: {
						atmosphereUid: loaded.atmospheres[0].uid,
					},
				},
			};
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			const [first, second] = initial.items;
			const candidates: RuntimeSchema.Type[] = [
				replaceFirstFn(initial, {
					location: {
						space: ValidationIds.missing,
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
				replaceFirstFn(initial, {
					location: second.location,
				}),
				{
					...initial,
					spaces: initial.spaces.map((row) => ({
						...row,
						activeDef: StartTestUids.missingSpace,
					})),
				},
				{
					...initial,
					spaces: [],
				},
				{
					...initial,
					atmosphereBySpace: {
						[space]: {
							atmosphereUid: 9998,
						},
					},
				},
				{
					...initial,
					atmosphereBySpace: {
						[space]: {
							atmosphereUid: loaded.atmospheres[0].uid,
							transition: {
								fromAtmosphereUid: loaded.atmospheres[0].uid,
								duration: 1,
								elapsed: 1,
							},
						},
					},
				},
				{
					...initial,
					currentSpace: ValidationIds.missing,
				},
				{
					...initial,
					previousSpace: ValidationIds.missing,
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
					spaces: [
						...initial.spaces,
						{
							id: ValidationIds.ownedSpace,
							ownerId: ValidationIds.missing,
							creatingDef: StartTestUids.remote,
							activeDef: StartTestUids.remote,
						},
					],
				},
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
				expect(
					yield* validation.checkFx({
						runtime: {
							...candidate,
							time: 721,
						},
						previousRuntime: candidate,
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

it("reuses proven Job inputs while rechecking changed Jobs, identities and recipes", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: JobTestUids.line,
			});
			const initial = yield* readRuntimeFx();
			const validation = yield* createRuntimeValidationFx();
			expect(
				(yield* validation.checkFx({
					runtime: initial,
				})).issues,
			).toEqual([]);
			expect(
				(yield* validation.checkFx({
					runtime: {
						...initial,
						items: initial.items.map((item) => ({
							...item,
							revision: item.revision + 1_000_000,
						})),
					},
					previousRuntime: initial,
				})).issues,
			).toEqual([]);
			const candidates: RuntimeSchema.Type[] = [
				{
					...initial,
					jobs: initial.jobs.map((job) => ({
						...job,
						ownerItemId: initial.items.find(
							(item) => item.item.uid === JobTestUids.tool,
						)!.id,
					})),
				},
				{
					...initial,
					items: initial.items.map((item) =>
						item.id === owner.id
							? {
									...item,
									id: 1_000_000,
								}
							: item,
					),
				},
				{
					...initial,
					items: initial.items.map((item) =>
						item.id === owner.id
							? {
									...item,
									item: {
										...item.item,
										production: undefined,
									},
								}
							: item,
					),
				},
			];
			expect(candidates[0].items).toBe(initial.items);
			for (const candidate of candidates) {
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
				expect(
					yield* validation.checkFx({
						runtime: {
							...candidate,
							time: candidate.time + 1,
						},
						previousRuntime: candidate,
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

it("rejects a changed local state without publication or save changes", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const transitions = yield* CommittedTransitionsFx;
			const initial = yield* transitions.read;
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						time: 721,
					},
				] as const),
			);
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
								itemId: ValidationIds.first,
								counterUid: ValidationUids.energy,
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
					checkpoint: {
						sequence: 0,
						identityCursor: 3000,
						random: [
							1,
							2,
							3,
							4,
						],
						state: fromRuntimeFn({
							runtime: createRuntimeFn(),
						}),
					},
				}),
			),
		),
	);
});
