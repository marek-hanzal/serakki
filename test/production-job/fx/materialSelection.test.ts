import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";
import {
	createConfigFn,
	target,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it.each([
	"consume",
	"reserve",
] as const)(
	"keeps late supply out of one selected %s cohort, including after save hydration",
	(mode) => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* spawnWaterFx("selected");
				yield* enqueueLineFx(target);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const selected = yield* readRuntimeFx();
				expect(selected.jobQueue[0].materialSelected).toBe(true);
				expect(selected.items.find((item) => item.id === "selected")?.location.scope).toBe(
					"delivery",
				);
				const state = StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: selected,
							}),
						),
					),
				);
				const hydrated = yield* fromStateFx({
					state,
				});
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						hydrated,
					] as const),
				);
				yield* spawnWaterFx("late", 4);
				expect(yield* autofillLineInputFx(target)).toBe(0);
				const execution = readItemLineUseFn({
					item: hydrated.items[0].item,
					executionUid: target.executionUid,
				});
				if (execution === undefined)
					return yield* Effect.die(new Error("Expected hydrated execution."));
				const inputs = yield* readItemLineInputsFx({
					...target,
					line: execution,
					runtime: yield* readRuntimeFx(),
				});
				expect(inputs[0]).toMatchObject({
					type: "materials",
					canAutofill: false,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 600,
				});
				const running = yield* readRuntimeFx();
				expect(running.jobs).toHaveLength(1);
				expect(running.items.find((item) => item.id === "late")?.location.scope).toBe(
					"board",
				);
				expect(running.items.find((item) => item.id === "selected")?.location.scope).toBe(
					mode === "consume" ? "job" : "reserved",
				);
				expect(
					(yield* checkRuntimeFx({
						runtime: running,
					})).issues,
				).toEqual([]);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2_000,
				});
				yield* enqueueLineFx(target);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				expect(
					(yield* readRuntimeFx()).items.find((item) => item.id === "late")?.location
						.scope,
				).toBe(mode === "consume" ? "delivery" : "board");
			}).pipe(
				useGameFx({
					config: createConfigFn(1, mode),
				}),
			),
		);
	},
);

it("seals already incoming targeted material before late supply", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("selected");
			expect(yield* autofillLineInputFx(target)).toBe(1);
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobQueue[0].materialSelected).toBe(true);
			yield* spawnWaterFx("late", 4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 600,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.jobs).toHaveLength(1);
			expect(runtime.items.find((item) => item.id === "late")?.location.scope).toBe("board");
		}).pipe(
			useGameFx({
				config: createConfigFn(1),
			}),
		),
	);
});

it("preserves partial staging until the complete exact quantity, then excludes late supply", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("first");
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const partial = yield* readRuntimeFx();
			expect(partial.jobQueue[0].materialSelected).toBeUndefined();
			expect(partial.items.find((item) => item.id === "first")?.location.scope).toBe(
				"delivery",
			);
			yield* spawnWaterFx("second", 2);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobQueue[0].materialSelected).toBe(true);
			yield* spawnWaterFx("late", 4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 600,
			});
			const running = yield* readRuntimeFx();
			expect(running.jobs).toHaveLength(1);
			expect(
				running.items
					.filter((item) => item.location.scope === "job")
					.map((item) => item.id),
			).toEqual([
				"first",
				"second",
			]);
			expect(running.items.find((item) => item.id === "late")?.location.scope).toBe("board");
		}).pipe(
			useGameFx({
				config: createConfigFn(2),
			}),
		),
	);
});

it("keeps a lost selected material blocked and prevents a later same-line request from replacing it", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("selected");
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			// Represents a selected identity's completed expiry; new stock must not replace its cohort.
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.filter((item) => item.id !== "selected"),
					},
				] as const),
			);
			yield* spawnWaterFx("late", 4);
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 600,
			});
			const blocked = yield* readRuntimeFx();
			expect(blocked.jobs).toEqual([]);
			expect(blocked.jobQueue).toHaveLength(2);
			expect(blocked.items.find((item) => item.id === "late")?.location.scope).toBe("board");
			yield* clearItemJobQueueFx(target);
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 800,
			});
			expect((yield* readRuntimeFx()).jobs).toHaveLength(1);
		}).pipe(
			useGameFx({
				config: createConfigFn(1),
			}),
		),
	);
});
