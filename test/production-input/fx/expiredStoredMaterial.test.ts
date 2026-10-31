import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { planLineInputAutofillFx } from "~/production-input/fx/planLineInputAutofillFx";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import {
	config,
	state,
	boardFn,
	expireStoredMaterialFx,
	replaceBlockerWithFreshMaterialFx,
} from "./expiredStoredMaterial.test/fixture";

it("keeps a terminal-blocked root's capacity occupied without treating it as usable supply", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* expireStoredMaterialFx;
			const before = yield* replaceBlockerWithFreshMaterialFx;
			const plan = yield* planLineInputAutofillFx({
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "work",
				}),
				runtime: before,
			});
			expect(plan).toEqual({
				entry: [],
				remainingMissingQuantity: 1,
				materialByInputIndex: new Map([
					[
						0,
						{
							sourceQuantity: 1,
							incomingClaimQuantity: 0,
						},
					],
				]),
			});
			for (let attempt = 0; attempt < 2; attempt += 1) {
				expect(
					yield* autofillLineInputFx({
						ownerItemId: "owner",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "work",
						}),
						inputIndex: 0,
					}),
				).toBe(0);
				expect(yield* readRuntimeFx()).toBe(before);
			}
			expect(
				(yield* checkRuntimeFx({
					runtime: before,
				})).issues,
			).toEqual([]);
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
});

it("fills only genuinely free range capacity and counts delivery claims even for coverage probes", () => {
	const variant = GameConfigSchema.parse({
		...config,
		items: {
			...config.items,
			producer: {
				...config.items.producer,
				lines: [
					{
						...config.items.producer.lines[0],
						input: [
							{
								...config.items.producer.lines[0].input[0],
								quantity: {
									min: 2,
									max: 2,
								},
							},
						],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: config.items.producer.lines[0].uid,
							lineUid: config.items.producer.lines[0].uid,
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* expireStoredMaterialFx;
			yield* replaceBlockerWithFreshMaterialFx;
			const blocker = (yield* readRuntimeFx()).items.find((item) => item.id === "blocker:2")!;
			yield* removeCheatItemFx({
				itemId: blocker.id,
				revision: blocker.revision,
			});
			yield* spawnItemFx({
				id: "other",
				itemUid: "food",
				location: boardFn(2),
			});
			expect(
				yield* autofillLineInputFx({
					ownerItemId: "owner",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "work",
					}),
					inputIndex: 0,
				}),
			).toBe(1);
			const runtime = yield* readRuntimeFx();
			expect(runtime.items.find((item) => item.id === "fresh")?.location.scope).toBe(
				"delivery",
			);
			expect(runtime.items.find((item) => item.id === "other")?.location.scope).toBe("board");
			expect(
				yield* planLineInputAutofillFx({
					ownerItemId: "owner",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "work",
					}),
					runtime,
				}),
			).toEqual({
				entry: [],
				remainingMissingQuantity: 1,
				materialByInputIndex: new Map([
					[
						0,
						{
							sourceQuantity: 1,
							incomingClaimQuantity: 1,
						},
					],
				]),
			});
			const coverage = yield* readLineInputAutofillCoverageFx({
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "work",
				}),
				runtime,
			});
			expect(coverage.type).toBe("incomplete");
			expect(coverage.plan).toEqual({
				entry: [],
				remainingMissingQuantity: 2,
				materialByInputIndex: new Map([
					[
						0,
						{
							sourceQuantity: 1,
							incomingClaimQuantity: 1,
						},
					],
				]),
			});
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
		}).pipe(
			useGameFx({
				config: variant,
				state,
			}),
		),
	);
});

it("does not count an expiring in-flight claim as usable or available capacity", () => {
	const delivering = StateSchema.parse({
		...state,
		items: [
			...state.items.filter(
				(item) => item.id !== "stale" && item.id !== "blocker:1" && item.id !== "blocker:2",
			),
			{
				id: "fresh",
				itemUid: "food",
				location: boardFn(2),
				schedule: {
					remainingDurationMs: 10_000,
				},
			},
			{
				id: "outbound",
				itemUid: "food",
				schedule: {
					remainingDurationMs: 0,
				},
				location: {
					scope: "delivery",
					phase: "outbound",
					generation: 0,
					origin: boardFn(1),
					remainingDurationMs: 300,
					target: {
						kind: "line-input",
						ownerItemId: "owner",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "work",
						}),
						inputIndex: 0,
					},
				},
			},
		],
	});
	Effect.runSync(
		Effect.gen(function* () {
			const runtime = yield* readRuntimeFx();
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			expect(
				yield* planLineInputAutofillFx({
					ownerItemId: "owner",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "work",
					}),
					runtime,
				}),
			).toEqual({
				entry: [],
				remainingMissingQuantity: 1,
				materialByInputIndex: new Map([
					[
						0,
						{
							sourceQuantity: 1,
							incomingClaimQuantity: 1,
						},
					],
				]),
			});
			expect(
				yield* autofillLineInputFx({
					ownerItemId: "owner",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "work",
					}),
					inputIndex: 0,
				}),
			).toBe(0);
			expect(yield* readRuntimeFx()).toBe(runtime);
		}).pipe(
			useGameFx({
				config,
				state: delivering,
			}),
		),
	);
});
