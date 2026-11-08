import { Effect, Result } from "effect";
import {
	order,
	productionUid,
	locationFn,
	tableFn,
	configFn,
	prepareFx,
	attemptFx,
} from "./OrderOutcome.test/fixture";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

describe("Order Outcome transaction", () => {
	it("starts the nearest ready producer atomically and refuses missing materials without intent", () => {
		const config = configFn();
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx();
				const first = yield* startLineFx({
					ownerItemId: "near",
					productionUid,
				});
				const before = yield* readRuntimeFx();
				let identities = 0;
				const applied = yield* attemptFx(config, before).pipe(
					Effect.provideService(
						RuntimeIdentityFx,
						Effect.sync(() => `proof:${++identities}`),
					),
				);
				const player = yield* startLineRuntimeFx({
					ownerItemId: "far",
					productionUid,
					runtime: before,
				});
				return {
					before,
					applied,
					player,
					first,
					identities,
					canonical: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.applied.runtime.jobs).toEqual([
			result.first,
			expect.objectContaining({
				ownerItemId: "far",
				productionUid,
				remainingMs: 500,
			}),
		]);
		expect(result.applied.runtime.jobs[1]?.productionUid).toBe(result.player.job.productionUid);
		expect(result.applied.runtime.items.some(({ id }) => id === "ticket")).toBe(true);
		expect(
			result.applied.runtime.items.find(({ id }) => id === "far")?.counters?.coins?.value,
		).toBe(5);
		// Start creates only the Job identity; the completion Counter is untouched.
		expect(result.identities).toBe(1);
		expect(result.canonical).toBe(result.before);

		const missingConfig = configFn(true);
		const missing = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx();
				const before = yield* readRuntimeFx();
				return {
					before,
					applied: yield* attemptFx(missingConfig, before),
				};
			}).pipe(
				useGameFx({
					config: missingConfig,
				}),
			),
		);
		expect(missing.applied).toMatchObject({
			facts: [],
		});
		expect(missing.applied.runtime).toBe(missing.before);
		expect(missing.applied.runtime.jobs).toEqual([]);
	});

	it("rolls ticket consumption and provisional orders back when everyone refuses or a later sibling blocks", () => {
		const config = configFn();
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx();
				const before = yield* readRuntimeFx();
				const late = yield* attemptFx(config, before, [
					order,
					order,
					order,
				]);
				const full = {
					...before,
					jobs: [
						"near",
						"far",
					].map((ownerItemId) => ({
						id: `busy:${ownerItemId}`,
						ownerItemId,
						productionUid,
						durationMs: 500,
						remainingMs: 500,
					})),
				};
				const refused = yield* attemptFx(config, full);
				return {
					before,
					late,
					full,
					refused,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.late).toMatchObject({
			runtime: result.before,
			facts: [],
		});
		expect(result.late.runtime).toBe(result.before);
		expect(result.refused).toMatchObject({
			runtime: result.full,
			facts: [],
		});
		expect(result.refused.runtime.items.some(({ id }) => id === "ticket")).toBe(true);
	});

	it("uses Chebyshev ties and reach, skips absent Counter candidates and rejects invalid recipes", () => {
		const config = configFn();
		config.spaces[0].height = 3;
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx();
				const before = yield* readRuntimeFx();
				const diagonal = yield* attemptFx(config, {
					...before,
					items: before.items.map((item) => {
						if (item.id === "near")
							return {
								...item,
								location: locationFn(2, 2),
							};
						if (item.id === "far")
							return {
								...item,
								location: locationFn(3, 0),
							};
						return item;
					}),
				});
				const tied = {
					...before,
					items: before.items
						.map((item) =>
							item.id === "far"
								? {
										...item,
										location: locationFn(0, 1),
									}
								: item,
						)
						.toReversed(),
				};
				const tie = yield* attemptFx(config, tied);
				const range = yield* attemptFx(
					config,
					{
						...before,
						items: before.items.filter(({ id }) => id !== "near"),
					},
					[
						{
							...order,
							target: {
								type: "query",
								itemUid: "forge",
								distance: "close",
							},
						},
					],
				);
				const absentCounter = {
					...before,
					items: before.items.map((item) =>
						item.id === "near"
							? {
									...item,
									counters: {},
								}
							: item,
					),
				};
				const skippedMissing = yield* Effect.result(attemptFx(config, absentCounter));
				const wrongUse = yield* Effect.result(
					attemptFx(config, before, [
						{
							...order,
							productionUid: "line:forge:run",
						},
					]),
				);
				return {
					diagonal,
					tie,
					range,
					skippedMissing,
					wrongUse,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.diagonal.runtime.jobs[0]?.ownerItemId).toBe("near");
		expect(result.tie.runtime.jobs[0]?.ownerItemId).toBe("near");
		expect(result.range.runtime.jobs).toEqual([]);
		expect(result.range.facts).toEqual([]);
		expect(Result.isSuccess(result.skippedMissing)).toBe(true);
		if (Result.isSuccess(result.skippedMissing))
			expect(
				result.skippedMissing.success.runtime.jobs.map(({ ownerItemId }) => ownerItemId),
			).toEqual([
				"far",
			]);

		expect(result.wrongUse).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "OrderReferenceError",
			},
		});
	});

	it("does not substitute new or replaced targets after resolution", () => {
		const config = configFn();
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx();
				const before = yield* readRuntimeFx();
				const prepared = yield* resolveOutcomeTableFx({
					definitions: config.items.water,
					ownerItemId: "source",
					origin: locationFn(0),
					outcome: tableFn([
						order,
					]),
				});
				const old = before.items.find(({ id }) => id === "near")!;
				const changed = {
					...before,
					items: [
						...before.items.filter(({ id }) => id !== "near" && id !== "far"),
						{
							...old,
							id: "new",
						},
						{
							...old,
							item: {
								...old.item,
								uid: "tool",
							},
						},
					],
				};
				const applied = yield* applyOutcomeTableFx({
					outcome: prepared,
					runtime: changed,
				});
				return {
					applied,
					before,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.applied).toMatchObject({
			type: "block",
			error: {
				_tag: "OrderUnavailableError",
			},
		});
	});

	it("repeats conditional Interval Orders, persists paid Jobs, and credits time only in later steps", () => {
		const config = configFn();
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const accepted = yield* readRuntimeFx();
				const events = (yield* (yield* CommittedTransitionsFx).read).events;
				const hydrated = yield* fromStateFx({
					state: fromRuntimeFn({
						runtime: accepted,
					}),
				});
				const started = yield* advanceRuntimeStepFx(hydrated);
				const next = yield* advanceRuntimeStepFx(started.runtime);
				return {
					accepted,
					events,
					hydrated,
					started: started.runtime,
					next: next.runtime,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.accepted.jobs).toEqual([
			expect.objectContaining({
				ownerItemId: "near",
				productionUid,
				durationMs: 500,
				remainingMs: 500,
			}),
		]);
		expect(result.accepted.items.some(({ id }) => id === "ticket")).toBe(true);
		expect(result.events.filter(({ type }) => type === "job:started")).toHaveLength(1);
		expect(result.hydrated.jobs).toEqual(result.accepted.jobs);
		expect(result.started.jobs).toEqual([
			expect.objectContaining({
				ownerItemId: "near",
				productionUid,
				durationMs: 500,
				remainingMs: 400,
			}),
			expect.objectContaining({
				ownerItemId: "far",
				productionUid,
				durationMs: 500,
				remainingMs: 500,
			}),
		]);
		expect(result.started.items.find(({ id }) => id === "near")?.counters?.coins?.value).toBe(
			5,
		);
		expect(result.next.jobs).toHaveLength(2);
		expect(result.next.items.find(({ id }) => id === "near")?.counters?.coins?.value).toBe(5);
	});
});
