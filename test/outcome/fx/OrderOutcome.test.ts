import { Effect, Result } from "effect";
import {
	order,
	productionUid,
	locationFn,
	tableFn,
	configFn,
	prepareFx,
	attemptFx,
	OrderTestUids as O,
} from "./OrderOutcome.test/fixture";
import { describe, expect, it } from "vitest";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

describe("Order Outcome transaction", () => {
	it("starts the nearest ready producer atomically and refuses missing materials without intent", () => {
		const config = configFn();
		const result = Effect.runSync(
			Effect.gen(function* () {
				const roles = yield* prepareFx();
				const first = yield* startLineFx({
					ownerItemId: roles.near.id,
					productionUid,
				});
				const before = yield* readRuntimeFx();
				const store = yield* RuntimeStoreFx;
				const cursor = (yield* store.readCheckpoint).identityCursor;
				const applied = yield* attemptFx(config, before);
				const identities = (yield* store.readCheckpoint).identityCursor - cursor;
				const player = yield* modifyRuntimeFx((canonical) =>
					Effect.gen(function* () {
						const started = yield* startLineRuntimeFx({
							ownerItemId: roles.far.id,
							productionUid,
							runtime: before,
						});
						return [
							started,
							canonical,
							[],
						] as const;
					}),
				);
				return {
					roles,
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
				ownerItemId: result.roles.far.id,
				productionUid,
				remainingMs: 500,
			}),
		]);
		expect(result.applied.runtime.jobs[1]?.productionUid).toBe(result.player.job.productionUid);
		expect(result.applied.runtime.items.some(({ id }) => id === result.roles.ticket.id)).toBe(
			true,
		);
		expect(
			result.applied.runtime.items.find(({ id }) => id === result.roles.far.id)?.counters?.[
				O.coins
			]?.value,
		).toBe(5);
		// Starting work issues only its Job; the completion Counter remains untouched.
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
				const roles = yield* prepareFx();
				const before = yield* readRuntimeFx();
				const late = yield* attemptFx(config, before, [
					order,
					order,
					order,
				]);
				const full = yield* modifyRuntimeFx((canonical) =>
					Effect.gen(function* () {
						const allocator = yield* RuntimeIdAllocatorFx;
						const jobs = [];
						for (const ownerItemId of [
							roles.near.id,
							roles.far.id,
						])
							jobs.push({
								id: yield* allocator.issue,
								ownerItemId,
								productionUid,
								durationMs: 500,
								remainingMs: 500,
							});
						return [
							{
								...before,
								jobs,
							},
							canonical,
							[],
						] as const;
					}),
				);
				const refused = yield* attemptFx(config, full);
				return {
					roles,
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
		expect(result.refused.runtime.items.some(({ id }) => id === result.roles.ticket.id)).toBe(
			true,
		);
	});

	it("uses Chebyshev ties and reach, skips absent Counter candidates and rejects invalid recipes", () => {
		const config = configFn();
		config.spaces[0].height = 3;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const roles = yield* prepareFx();
				const before = yield* readRuntimeFx();
				const diagonal = yield* attemptFx(config, {
					...before,
					items: before.items.map((item) => {
						if (item.id === roles.near.id)
							return {
								...item,
								location: locationFn(before, 2, 2),
							};
						if (item.id === roles.far.id)
							return {
								...item,
								location: locationFn(before, 3, 0),
							};
						return item;
					}),
				});
				// The tie is an unpublished candidate, including its deliberately overlapping cell.
				const tied = {
					...before,
					items: before.items
						.map((item) =>
							item.id === roles.far.id
								? {
										...item,
										location: locationFn(before, 0, 1),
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
						items: before.items.filter(({ id }) => id !== roles.near.id),
					},
					[
						{
							...order,
							target: {
								type: "query",
								itemUid: U.forge,
								distance: "close",
							},
						},
					],
				);
				const absentCounter = {
					...before,
					items: before.items.map((item) =>
						item.id === roles.near.id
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
							productionUid: U.line,
						},
					]),
				);
				return {
					roles,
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
		expect(result.diagonal.runtime.jobs[0]?.ownerItemId).toBe(result.roles.near.id);
		expect(result.tie.runtime.jobs[0]?.ownerItemId).toBe(result.roles.near.id);
		expect(result.range.runtime.jobs).toEqual([]);
		expect(result.range.facts).toEqual([]);
		expect(Result.isSuccess(result.skippedMissing)).toBe(true);
		if (Result.isSuccess(result.skippedMissing))
			expect(
				result.skippedMissing.success.runtime.jobs.map(({ ownerItemId }) => ownerItemId),
			).toEqual([
				result.roles.far.id,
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
				const roles = yield* prepareFx();
				const before = yield* readRuntimeFx();
				return yield* modifyRuntimeFx((canonical) =>
					Effect.gen(function* () {
						const prepared = yield* resolveOutcomeTableFx({
							definitions: config.items[U.water],
							ownerItemId: roles.source.id,
							origin: locationFn(before, 0),
							outcome: tableFn([
								order,
							]),
						});
						const definitions = yield* GameConfigFx;
						const forge = definitions.itemById.get(U.forge);
						const tool = definitions.itemById.get(U.tool);
						if (forge === undefined || tool === undefined)
							throw new Error("Missing Order definitions");
						const fresh = yield* createRuntimeItemFx({
							id: yield* (yield* RuntimeIdAllocatorFx).issue,
							item: forge,
							location: locationFn(before, 3),
						});
						const changed = {
							...before,
							items: [
								...before.items.filter(
									({ id }) => id !== roles.near.id && id !== roles.far.id,
								),
								fresh,
								{
									...roles.near,
									item: tool,
								},
							],
						};
						const applied = yield* applyOutcomeTableFx({
							outcome: prepared,
							runtime: changed,
						});
						return [
							{
								applied,
								before,
							},
							canonical,
							[],
						] as const;
					}),
				);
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
				const roles = yield* prepareFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const accepted = yield* readRuntimeFx();
				const events = (yield* (yield* CommittedTransitionsFx).read).events;
				return {
					roles,
					accepted,
					events,
					checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		const checkpoint = CheckpointSchema.parse(JSON.parse(JSON.stringify(result.checkpoint)));
		const continuation = Effect.runSync(
			Effect.gen(function* () {
				const hydrated = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const started = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				return {
					hydrated,
					started,
					next: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		expect(result.accepted.jobs).toEqual([
			expect.objectContaining({
				ownerItemId: result.roles.near.id,
				productionUid,
				durationMs: 500,
				remainingMs: 500,
			}),
		]);
		expect(result.accepted.items.some(({ id }) => id === result.roles.ticket.id)).toBe(true);
		expect(result.events.filter(({ type }) => type === "job:started")).toHaveLength(1);
		expect(continuation.hydrated.jobs).toEqual(result.accepted.jobs);
		expect(continuation.started.jobs).toEqual([
			expect.objectContaining({
				ownerItemId: result.roles.near.id,
				productionUid,
				durationMs: 500,
				remainingMs: 400,
			}),
			expect.objectContaining({
				ownerItemId: result.roles.far.id,
				productionUid,
				durationMs: 500,
				remainingMs: 500,
			}),
		]);
		expect(
			continuation.started.items.find(({ id }) => id === result.roles.near.id)?.counters?.[
				O.coins
			]?.value,
		).toBe(5);
		expect(continuation.next.jobs).toHaveLength(2);
		expect(
			continuation.next.items.find(({ id }) => id === result.roles.near.id)?.counters?.[
				O.coins
			]?.value,
		).toBe(5);
	});
});
