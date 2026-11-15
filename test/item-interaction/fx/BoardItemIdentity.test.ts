import type { EngineFact } from "~/game-event/type/EngineFact";
import { Deferred, Effect, Fiber, Result } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { applyCounterChangesFx } from "~/counter/fx/applyCounterChangesFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { activateRuntimeItemFx } from "~/item-interaction/fx/activateRuntimeItemFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { holdItemFx } from "~/item-interaction/fx/holdItemFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

const chargeUid = 201;
const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	counters: [
		{
			uid: chargeUid,
			title: "Charge",
		},
	],
	items: Object.fromEntries(
		Object.entries(base.items).map(([uid, item]) => [
			uid,
			{
				...item,
				trigger: item.uid === U.forge ? "action" : item.trigger,
				counters: [
					{
						uid: chargeUid,
						initial: 0,
						min: 0,
						max: 10,
					},
				],
				...(item.production === undefined
					? {}
					: {
							production: {
								...item.production,
								lines: item.production.lines.map((line) => ({
									...line,
									input: [],
									runWhile: undefined,
								})),
							},
						}),
			},
		]),
	),
});
const locationFn = (x: number, space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
const referenceFn = (item: RuntimeItemSchema.Type): BoardItemReference => {
	return {
		itemId: item.id,
		itemUid: item.item.uid,
		location: item.location,
	};
};

/** Holds the real canonical write lock while commands retain their pre-Counter references. */
const holdCounterWriteFx = (items: readonly BoardItemReference[]) =>
	Effect.gen(function* () {
		const entered = yield* Deferred.make<void>();
		const release = yield* Deferred.make<void>();
		const fiber = yield* modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				yield* Deferred.succeed(entered, undefined);
				yield* Deferred.await(release);
				let draft = runtime;
				const facts: EngineFact[] = [];
				for (const item of items) {
					const changed = yield* applyCounterChangesFx({
						runtime: draft,
						outcome: [
							{
								type: "counter",
								counterUid: chargeUid,
								delta: 1,
								itemId: item.itemId,
								itemUid: item.itemUid,
							},
						],
					});
					draft = changed.runtime;
					for (const effect of changed.effects) facts.push(...effect.facts);
				}
				return [
					undefined,
					draft,
					facts,
				] as const;
			}),
		).pipe(Effect.forkChild);
		yield* Deferred.await(entered);
		return {
			release,
			fiber,
		};
	});

const holdRelocationFx = (itemId: RuntimeIdSchema.Type) =>
	Effect.gen(function* () {
		const entered = yield* Deferred.make<void>();
		const release = yield* Deferred.make<void>();
		const fiber = yield* modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				yield* Deferred.succeed(entered, undefined);
				yield* Deferred.await(release);
				const item = runtime.items.find((item) => item.id === itemId);
				if (item === undefined) throw new Error("Missing relocation owner.");
				const moved = yield* reviseRuntimeItemFx({
					item: {
						...item,
						location: locationFn(4, item.location.space),
					},
				});
				return [
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) => (item.id === itemId ? moved : item)),
					},
				] as const;
			}),
		).pipe(Effect.forkChild);
		yield* Deferred.await(entered);
		return {
			release,
			fiber,
		};
	});

describe("Board Item semantic identity", () => {
	for (const kind of [
		"start",
	] as const) {
		it.effect(
			`${kind} admits a Counter change but rechecks relocation inside the original Runtime lock`,
			() =>
				Effect.gen(function* () {
					const owner = yield* spawnItemFx({
						itemUid: U.forge,
						spaceUid: U.home,
						position: {
							x: 0,
							y: 0,
						},
					});
					const item = referenceFn(owner);
					const counter = yield* holdCounterWriteFx([
						item,
					]);
					const accepted = yield* activateRuntimeItemFx({
						item,
					}).pipe(Effect.forkChild);
					yield* Effect.yieldNow;
					yield* Deferred.succeed(counter.release, undefined);
					yield* Fiber.join(counter.fiber);
					expect(yield* Fiber.join(accepted)).toBe("accepted");
					const queued = yield* readRuntimeFx();
					expect(
						queued.items.find((candidate) => candidate.id === owner.id)?.revision,
					).not.toBe(owner.revision);
					expect(queued.jobs).toHaveLength(1);

					const second = yield* spawnItemFx({
						itemUid: U.forge,
						spaceUid: U.home,
						position: {
							x: 1,
							y: 0,
						},
					});
					const relocation = yield* holdRelocationFx(second.id);
					const stale = yield* activateRuntimeItemFx({
						item: referenceFn(second),
					}).pipe(Effect.forkChild);
					yield* Effect.yieldNow;
					yield* Deferred.succeed(relocation.release, undefined);
					yield* Fiber.join(relocation.fiber);
					expect(yield* Fiber.join(stale)).toBe("stale");
					expect(
						(yield* readRuntimeFx()).jobs.some(
							(request) => request.ownerItemId === second.id,
						),
					).toBe(false);
				}).pipe(
					useGameFx({
						config,
					}),
				),
		);
	}

	it.effect(
		"selects and applies a held drop after a preceding source and competing target Counter change in one commit",
		() =>
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.tool,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const sourceReference = referenceFn(source);
				const targetReference = referenceFn(target);
				const first = yield* holdCounterWriteFx([
					sourceReference,
				]);
				const holding = yield* holdItemFx(sourceReference).pipe(Effect.forkChild);
				yield* Effect.yieldNow;
				yield* Deferred.succeed(first.release, undefined);
				yield* Fiber.join(first.fiber);
				const hold = yield* Fiber.join(holding);
				if (hold === null) throw new Error("Counter change retired a valid hold.");
				const command = {
					kind: "semantic" as const,
					source: sourceReference,
					itemHoldId: hold.holdId,
					target: {
						kind: "slot" as const,
						location: targetReference.location,
						occupant: {
							itemId: target.id,
							itemUid: target.item.uid,
						},
					},
				};
				expect(yield* readDropItemPreviewFx(command)).toEqual({
					kind: "swap",
				});
				const store = yield* RuntimeStoreFx;
				const before = yield* store.read;
				const counter = yield* holdCounterWriteFx([
					targetReference,
				]);
				const dropping = yield* dropItemFx(command).pipe(Effect.forkChild);
				yield* Effect.yieldNow;
				yield* Deferred.succeed(counter.release, undefined);
				yield* Fiber.join(counter.fiber);
				expect((yield* Fiber.join(dropping)).kind).toBe("swap");
				const after = yield* store.read;
				expect(after.sequence).toBe(before.sequence + 2);
				if (after.previousRuntime === null)
					throw new Error("Expected the committed drop's previous Runtime.");
				expect(
					after.previousRuntime.items.find((item) => item.id === source.id)?.itemHoldId,
				).toBe(hold.holdId);
				expect(after.runtime.items.find((item) => item.id === source.id)).toMatchObject({
					location: targetReference.location,
					itemHoldId: undefined,
					counters: {
						[chargeUid]: {
							min: 0,
							max: 10,
							value: 1,
						},
					},
				});
				expect(after.runtime.items.find((item) => item.id === target.id)).toMatchObject({
					location: sourceReference.location,
					counters: {
						[chargeUid]: {
							min: 0,
							max: 10,
							value: 1,
						},
					},
				});
				expect(after.events.map((event) => event.type)).toEqual([
					"item:swapped",
				]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
	);

	it.effect(
		"deletes semantic intent after a waiting Counter update while strict removal rejects the old revision",
		() => {
			let cheatsEnabled = false;
			return Effect.gen(function* () {
				const semantic = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const exact = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const counter = yield* holdCounterWriteFx([
					referenceFn(semantic),
					referenceFn(exact),
				]);
				const removing = yield* removeCheatItemFx({
					kind: "semantic",
					item: referenceFn(semantic),
				}).pipe(Effect.forkChild);
				const strict = yield* removeCheatItemFx({
					kind: "exact",
					item: {
						itemId: exact.id,
						revision: exact.revision,
					},
				}).pipe(Effect.result, Effect.forkChild);
				yield* Effect.yieldNow;
				yield* Deferred.succeed(counter.release, undefined);
				yield* Fiber.join(counter.fiber);
				yield* Fiber.join(removing);
				const rejected = yield* Fiber.join(strict);
				expect(Result.isFailure(rejected) && rejected.failure._tag).toBe(
					"RevisionConflictError",
				);
				const runtime = yield* readRuntimeFx();
				expect(runtime.items.some((item) => item.id === semantic.id)).toBe(false);
				expect(
					runtime.items.find((item) => item.id === exact.id)?.counters?.[chargeUid]
						?.value,
				).toBe(1);
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config,
				}),
			);
		},
	);

	it.effect(
		"rejects wrong identity, definition and cell references without acquiring a hold or deleting another Item",
		() => {
			let cheatsEnabled = false;
			return Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.tool,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const reference = referenceFn(source);
				const before = yield* readRuntimeFx();
				for (const stale of [
					{
						...reference,
						itemId: 99999,
					},
					{
						...reference,
						itemUid: U.tool,
					},
					{
						...reference,
						location: locationFn(3, source.location.space),
					},
				]) {
					expect(yield* holdItemFx(stale)).toBeNull();
					expect(
						yield* activateRuntimeItemFx({
							item: stale,
						}),
					).toBe("stale");
					const removal = yield* Effect.result(
						removeCheatItemFx({
							kind: "semantic",
							item: stale,
						}),
					);
					expect(Result.isFailure(removal) && removal.failure._tag).toBe(
						"BoardItemReferenceConflictError",
					);
					expect(
						yield* dropItemFx({
							kind: "semantic",
							source: stale,
							target: {
								kind: "slot",
								location: referenceFn(target).location,
								occupant: {
									itemId: target.id,
									itemUid: target.item.uid,
								},
							},
						}),
					).toMatchObject({
						kind: "reject",
						reason: "stale-source",
					});
				}
				expect(yield* readRuntimeFx()).toBe(before);
				const relocation = yield* holdRelocationFx(target.id);
				const drop = yield* dropItemFx({
					kind: "semantic",
					source: reference,
					target: {
						kind: "slot",
						location: referenceFn(target).location,
						occupant: {
							itemId: target.id,
							itemUid: target.item.uid,
						},
					},
				}).pipe(Effect.forkChild);
				yield* Effect.yieldNow;
				yield* Deferred.succeed(relocation.release, undefined);
				yield* Fiber.join(relocation.fiber);
				const relocated = yield* readRuntimeFx();
				expect(yield* Fiber.join(drop)).toMatchObject({
					kind: "reject",
					reason: "stale-target",
				});
				expect(yield* readRuntimeFx()).toBe(relocated);
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config,
				}),
			);
		},
	);
});
