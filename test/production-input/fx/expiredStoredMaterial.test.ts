import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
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

it("keeps a fired Lifetime root usable and occupying its exact input capacity", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* expireStoredMaterialFx;
			const before = yield* replaceBlockerWithFreshMaterialFx;
			const plan = yield* planLineInputAutofillFx({
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
				runtime: before,
			});
			expect(plan).toEqual({
				entry: [],
				remainingMissingQuantity: 0,
				remainingMissingQuantityWithIncoming: 0,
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
						executionUid: readItemLineUseUidFn({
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

it("fills only genuinely free input capacity and counts delivery claims even for coverage probes", () => {
	const variant = GameConfigSchema.parse({
		...config,
		items: {
			...config.items,
			producer: {
				...timeConditions,
				...config.items.producer,
				production: {
					...config.items.producer.production!,
					lines: config.items.producer.production!.lines.map((production) => ({
						...production,
						...config.items.producer.production!.lines[0],
						input: [
							{
								...config.items.producer.production!.lines[0].input[0],
								quantity: 2,
							},
						],
						uid: production.uid,
					})),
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
				kind: "exact",
				item: {
					itemId: blocker.id,
					revision: blocker.revision,
				},
			});
			yield* spawnItemFx({
				id: "other",
				itemUid: "food",
				location: boardFn(2),
			});
			expect(
				yield* autofillLineInputFx({
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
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
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "work",
					}),
					runtime,
				}),
			).toEqual({
				entry: [],
				remainingMissingQuantity: 0,
				remainingMissingQuantityWithIncoming: 0,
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
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
				runtime,
			});
			expect(coverage.type).toBe("incomplete");
			expect(coverage.plan).toEqual({
				entry: [],
				remainingMissingQuantity: 1,
				remainingMissingQuantityWithIncoming: 0,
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

it("counts a fired Lifetime delivery claim as incoming supply and occupied capacity", () => {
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
						executionUid: readItemLineUseUidFn({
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
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "work",
					}),
					runtime,
				}),
			).toEqual({
				entry: [],
				remainingMissingQuantity: 0,
				remainingMissingQuantityWithIncoming: 0,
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
					executionUid: readItemLineUseUidFn({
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
