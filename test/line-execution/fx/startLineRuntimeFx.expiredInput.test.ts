import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { constantLineConditions } from "~test/condition/support/constantConditions";
import { Cause, Effect, Exit, Option } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { resolveLineStartFx } from "~/line-execution/fx/resolveLineStartFx";
import { startLineRuntimeFx } from "~/line-execution/fx/startLineRuntimeFx";
import { attemptQueuedLineStartFx } from "~/line-execution/fx/attemptQueuedLineStartFx";
import { useGameFx } from "~test/support/useGameFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import {
	config,
	state,
	expireStoredMaterialFx,
} from "~test/production-input/fx/expiredStoredMaterial.test/fixture";

it.each([
	"consume",
	"reserve",
] as const)(
	"waits for stored expiry before starting a %s job and resumes without losing usable input",
	(mode) => {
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
									mode,
									quantity: {
										min: 1,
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
								uid: {
									...config.items.producer.lines[0],
									input: [
										{
											...config.items.producer.lines[0].input[0],
											mode,
											quantity: {
												min: 1,
												max: 2,
											},
										},
									],
								}.uid,
								lineUid: {
									...config.items.producer.lines[0],
									input: [
										{
											...config.items.producer.lines[0].input[0],
											mode,
											quantity: {
												min: 1,
												max: 2,
											},
										},
									],
								}.uid,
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
		const loaded = StateSchema.parse({
			...state,
			items: [
				...state.items,
				{
					id: "usable",
					itemUid: "food",
					schedule: {
						remainingDurationMs: 10_000,
					},
					location: {
						scope: "input",
						ownerItemId: "owner",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "work",
						}),
						inputIndex: 0,
					},
				},
			],
		});
		Effect.runSync(
			Effect.gen(function* () {
				const before = yield* expireStoredMaterialFx;
				const resolution = yield* resolveLineStartFx({
					ownerItemId: "owner",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "work",
					}),
					runtime: before,
				});
				expect(resolution.ready).toBe(false);
				expect(resolution.run.input[0].resolution).toMatchObject({
					storedQuantity: 2,
					runQuantity: 1,
					missingQuantity: 0,
					availableCapacity: 0,
				});
				const start = yield* Effect.exit(
					startLineRuntimeFx({
						ownerItemId: "owner",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "work",
						}),
						runtime: before,
					}),
				);
				expect(start).toMatchObject({
					_tag: "Failure",
				});
				if (Exit.isSuccess(start))
					throw new Error("Expired input unexpectedly admitted a job.");
				expect(Option.getOrUndefined(Cause.findErrorOption(start.cause))).toMatchObject({
					_tag: "LineRunUnavailableError",
				});
				expect(yield* readRuntimeFx()).toBe(before);

				// The player's intent is accepted; only the physical start is blocked.
				yield* enqueueLineFx({
					ownerItemId: "owner",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "work",
					}),
				});
				const queued = yield* readRuntimeFx();
				const request = queued.jobQueue[0];
				for (let attempt = 0; attempt < 2; attempt += 1) {
					const result = yield* attemptQueuedLineStartFx({
						requestId: request.id,
						runtime: queued,
					});
					expect(result.type).toBe("blocked");
					expect(result.runtime).toBe(queued);
				}
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				const waiting = yield* readRuntimeFx();
				expect(waiting.jobQueue[0]).toBe(request);
				expect(waiting.jobs).toEqual([]);
				expect(
					waiting.items.find((item) => item.id === "owner")?.remainingUnits,
				).toBeUndefined();
				expect(waiting.items.find((item) => item.id === "stale")?.location.scope).toBe(
					"input",
				);
				expect(waiting.items.find((item) => item.id === "usable")?.location.scope).toBe(
					"input",
				);

				for (const id of [
					"blocker:2",
					"blocker:3",
				]) {
					const blocker = (yield* readRuntimeFx()).items.find((item) => item.id === id)!;
					yield* removeCheatItemFx({
						itemId: id,
						revision: blocker.revision,
					});
				}
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				const started = yield* readRuntimeFx();
				expect(started.jobQueue).toEqual([]);
				expect(started.jobs).toHaveLength(1);
				expect(started.items.some((item) => item.id === "stale")).toBe(false);
				expect(started.items.filter((item) => item.item.uid === "waste")).toHaveLength(2);
				expect(started.items.find((item) => item.id === "owner")?.remainingUnits).toBe(4);
				expect(started.items.find((item) => item.id === "usable")?.location.scope).toBe(
					mode === "consume" ? "job" : "reserved",
				);
				expect(
					(yield* checkRuntimeFx({
						runtime: started,
					})).issues,
				).toEqual([]);
				const blocker = started.items.find((item) => item.id === "blocker:1")!;
				yield* removeCheatItemFx({
					itemId: blocker.id,
					revision: blocker.revision,
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 200,
				});
				const completed = yield* readRuntimeFx();
				expect(completed.jobs).toEqual([]);
				expect(completed.items.filter((item) => item.item.uid === "waste")).toHaveLength(2);
				expect(completed.items.find((item) => item.id === "owner")?.remainingUnits).toBe(4);
				expect(completed.items.find((item) => item.id === "usable")?.location.scope).toBe(
					mode === "consume" ? undefined : "board",
				);
				expect(
					(yield* checkRuntimeFx({
						runtime: completed,
					})).issues,
				).toEqual([]);
			}).pipe(
				useGameFx({
					config: variant,
					state: loaded,
				}),
			),
		);
	},
);

it("blocks only the affected line, letting a later actionable request overtake it", () => {
	const variant = GameConfigSchema.parse({
		...config,
		items: {
			...config.items,
			producer: {
				...config.items.producer,
				lines: [
					config.items.producer.lines[0],
					{
						...constantLineConditions,
						...config.items.producer.lines[0],
						uid: "other-line",
						input: [],
					},
				],
				production: {
					maxQueueSize: 2,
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
						{
							uid: "other-line",
							lineUid: "other-line",
							runtimeMs: 500,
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
			yield* enqueueLineFx({
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "work",
				}),
			});
			const pending = (yield* readRuntimeFx()).jobQueue[0];
			yield* enqueueLineFx({
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "other-line",
				}),
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.jobs).toHaveLength(1);
			expect(runtime.jobs[0].lineUid).toBe("other-line");
			expect(runtime.jobQueue).toEqual([
				pending,
			]);
			expect(runtime.items.find((item) => item.id === "stale")?.location.scope).toBe("input");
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
