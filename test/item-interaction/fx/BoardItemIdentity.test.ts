import type { EngineFact } from "~/game-event/type/EngineFact";
import { Deferred, Effect, Fiber, Result } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { applyCounterChangeFx } from "~/counter/fx/applyCounterChangeFx";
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
import { holdItemMovementFx } from "~/item-interaction/fx/holdItemMovementFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	items: Object.fromEntries(
		Object.entries(base.items).map(([uid, item]) => [
			uid,
			{
				...item,
				trigger: uid === "forge" ? "action" : item.trigger,
				counters: [
					{
						uid: "charge",
						title: "Charge",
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
const locationFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
const referenceFn = (item: RuntimeItemSchema.Type): BoardItemReference => {
	if (item.location.scope !== "board") throw new Error("Expected a Board Item.");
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
					const changed = yield* applyCounterChangeFx({
						runtime: draft,
						outcome: {
							type: "counter",
							counterUid: "charge",
							delta: 1,
							itemId: item.itemId,
							itemUid: item.itemUid,
						},
					});
					draft = changed.runtime;
					facts.push(...changed.facts);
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

const holdRelocationFx = (itemId: string) =>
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
						location: locationFn(4),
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
						id: "owner",
						itemUid: "forge",
						location: locationFn(0),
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
						id: "second-owner",
						itemUid: "forge",
						location: locationFn(1),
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
		"selects and applies a held drop after competing source and target Counter changes in one commit",
		() =>
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "source",
					itemUid: "water",
					location: locationFn(0),
				});
				const target = yield* spawnItemFx({
					id: "target",
					itemUid: "tool",
					location: locationFn(1),
				});
				const sourceReference = referenceFn(source);
				const targetReference = referenceFn(target);
				const first = yield* holdCounterWriteFx([
					sourceReference,
				]);
				const holding = yield* holdItemMovementFx(sourceReference).pipe(Effect.forkChild);
				yield* Effect.yieldNow;
				yield* Deferred.succeed(first.release, undefined);
				yield* Fiber.join(first.fiber);
				const hold = yield* Fiber.join(holding);
				if (hold === null) throw new Error("Counter change retired a valid hold.");
				const command = {
					kind: "semantic" as const,
					source: sourceReference,
					movementHoldId: hold.holdId,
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
					sourceReference,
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
					after.previousRuntime.items.find((item) => item.id === source.id)
						?.movementHoldId,
				).toBe(hold.holdId);
				expect(after.runtime.items.find((item) => item.id === source.id)).toMatchObject({
					location: targetReference.location,
					movementHoldId: undefined,
					counters: {
						charge: {
							value: 2,
						},
					},
				});
				expect(after.runtime.items.find((item) => item.id === target.id)).toMatchObject({
					location: sourceReference.location,
					counters: {
						charge: {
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
					id: "semantic",
					itemUid: "water",
					location: locationFn(0),
				});
				const exact = yield* spawnItemFx({
					id: "exact",
					itemUid: "water",
					location: locationFn(1),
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
					runtime.items.find((item) => item.id === exact.id)?.counters?.charge.value,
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
					id: "source",
					itemUid: "water",
					location: locationFn(0),
				});
				const target = yield* spawnItemFx({
					id: "target",
					itemUid: "tool",
					location: locationFn(1),
				});
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const reference = referenceFn(source);
				const before = yield* readRuntimeFx();
				for (const stale of [
					{
						...reference,
						itemId: "retired-source",
					},
					{
						...reference,
						itemUid: "tool",
					},
					{
						...reference,
						location: locationFn(3),
					},
				]) {
					expect(yield* holdItemMovementFx(stale)).toBeNull();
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
