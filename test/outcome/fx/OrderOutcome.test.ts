import { Effect } from "effect";
import {
	order,
	executionUid,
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
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { enqueueLineRuntimeFx } from "~/production-job/fx/enqueueLineRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

describe("Order Outcome transaction", () => {
	it("tries nearest accepting Production through player admission, with one identity and missing materials still queueable", () => {
		const config = configFn(true);
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx();
				const first = yield* enqueueLineFx({
					ownerItemId: "near",
					executionUid,
				});
				const before = yield* readRuntimeFx();
				let identities = 0;
				const applied = yield* attemptFx(config, before).pipe(
					Effect.provideService(
						RuntimeIdentityFx,
						Effect.sync(() => `proof:${++identities}`),
					),
				);
				const player = yield* enqueueLineRuntimeFx({
					ownerItemId: "far",
					executionUid,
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
		expect(result.applied.type).toBe("success");
		expect(result.applied.runtime.jobQueue).toEqual([
			result.first,
			expect.objectContaining({
				ownerItemId: "far",
				executionUid,
			}),
		]);
		expect(result.applied.runtime.jobQueue[1]?.executionUid).toBe(
			result.player.request.executionUid,
		);
		expect(result.applied.runtime.jobs).toEqual([]);
		expect(result.applied.runtime.items.some(({ id }) => id === "ticket")).toBe(false);
		expect(
			result.applied.runtime.items.find(({ id }) => id === "far")?.counters?.coins?.value,
		).toBe(5);
		expect(result.identities).toBe(1);
		expect(result.canonical).toBe(result.before);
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
					jobQueue: [
						{
							id: "pending:near",
							ownerItemId: "near",
							executionUid,
						},
						{
							id: "pending:far",
							ownerItemId: "far",
							executionUid,
						},
					],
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
			type: "block",
			runtime: result.before,
			facts: [],
		});
		expect(result.late.runtime).toBe(result.before);
		expect(result.refused).toMatchObject({
			type: "block",
			runtime: result.full,
			facts: [],
		});
		expect(result.refused.runtime.items.some(({ id }) => id === "ticket")).toBe(true);
	});

	it("uses stable slot ties and range, but never masks invalid reference or Counter state as another candidate", () => {
		const config = configFn();
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx();
				const before = yield* readRuntimeFx();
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
								query: {
									...(order.target.type === "query"
										? order.target.query
										: {
												selector: {
													type: "item",
													itemUid: "forge",
												},
											}),
									distance: "close",
								},
							},
						},
					],
				);
				const invalid = {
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
				const strict = yield* Effect.result(attemptFx(config, invalid));
				const wrongUse = yield* Effect.result(
					attemptFx(config, before, [
						{
							...order,
							productionUid: "line:forge:run",
						},
					]),
				);
				return {
					tie,
					range,
					strict,
					wrongUse,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.tie.runtime.jobQueue[0]?.ownerItemId).toBe("near");
		expect(result.range.type).toBe("block");
		expect(result.strict).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "CounterEvaluationError",
			},
		});
		expect(result.wrongUse).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "OrderReferenceError",
			},
		});
	});

	it("does not substitute new or replaced targets after resolution and sees earlier sibling capacity", () => {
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

	it("commits Reaction consumption with one exact use, persists the queue, and pays only in the next normal Tick phase", () => {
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
		expect(result.accepted.jobQueue).toHaveLength(1);
		expect(result.accepted.jobs).toEqual([]);
		expect(result.accepted.items.some(({ id }) => id === "ticket")).toBe(false);
		expect(result.events.filter(({ type }) => type === "job:queued")).toHaveLength(1);
		expect(result.hydrated.jobQueue).toEqual(result.accepted.jobQueue);
		expect(result.started.jobQueue).toEqual([]);
		expect(result.started.jobs).toEqual([
			expect.objectContaining({
				ownerItemId: "near",
				executionUid,
				lineUid: "line:forge:run",
				durationMs: 500,
				remainingMs: 500,
			}),
		]);
		expect(result.started.items.find(({ id }) => id === "near")?.counters?.coins?.value).toBe(
			2,
		);
		expect(result.next.jobs).toHaveLength(1);
		expect(result.next.items.find(({ id }) => id === "near")?.counters?.coins?.value).toBe(2);
	});
});
