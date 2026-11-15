import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	JobTestUids as U,
	createJobTestConfig,
	prepareJobLineFx,
} from "~test/production-job/support/jobTestConfig";

const prepareIdleOwnerInputsFx = Effect.fn("prepareIdleOwnerInputsFx")(function* () {
	const owner = yield* spawnItemFx({
		itemUid: U.forge,
		spaceUid: U.home,
		position: {
			x: 0,
			y: 0,
		},
	});
	for (let index = 0; index < 3; index++) {
		yield* spawnItemFx({
			itemUid: U.water,
			spaceUid: U.home,
			position: {
				x: index + 1,
				y: 0,
			},
		});
	}

	yield* spawnItemFx({
		itemUid: U.tool,
		spaceUid: U.home,
		position: {
			x: 4,
			y: 0,
		},
	});
	return owner;
});

describe("removeItemRuntimeTransitionFx owner lifecycle", () => {
	it("removes busy owners through exact and semantic cheats without refunds or completion", () => {
		for (const kind of [
			"exact",
			"semantic",
		] as const) {
			let cheatsEnabled = false;
			const config = createJobTestConfig();
			config.items[U.forge].production!.lines[0].outcome = {
				type: "sequence",
				outcome: [
					{
						type: "item",
						subject: "item",
						itemUid: U.water,
						placement: "drop",
						quantity: {
							min: 1,
							max: 1,
						},
					},
				],
			};

			const result = Effect.runSync(
				Effect.gen(function* () {
					const owner = yield* prepareJobLineFx();
					const started = yield* startLineFx({
						ownerItemId: owner.id,
						productionUid: U.line,
					});
					yield* Effect.sync(() => {
						cheatsEnabled = true;
					}).pipe(Effect.andThen(markCheatsEnabledFx()));
					const before = yield* readRuntimeFx();
					const removed = yield* removeCheatItemFx(
						kind === "exact"
							? {
									kind: "exact",
									item: {
										itemId: owner.id,
										revision: owner.revision,
									},
								}
							: {
									kind: "semantic",
									item: {
										itemId: owner.id,
										itemUid: owner.item.uid,
										location: owner.location,
									},
								},
					);
					const after = yield* readRuntimeFx();
					return {
						owner,
						after,
						removed,
						before,
						started,
						events: (yield* (yield* CommittedTransitionsFx).read).events,
					};
				}).pipe(
					useGameFx({
						cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
						config,
					}),
				),
			);

			expect(result.started.type).toBe("started");
			expect(result.before.jobs).toHaveLength(1);
			expect(result.before.items.filter(({ item }) => item.uid === U.water)).toHaveLength(3);
			expect(result.removed.id).toBe(result.owner.id);
			expect(result.after.jobs).toEqual([]);
			expect(result.after.items.some(({ id }) => id === result.owner.id)).toBe(false);
			expect(result.after.items.filter(({ item }) => item.uid === U.water)).toEqual(
				result.before.items.filter(({ item }) => item.uid === U.water),
			);
			expect(result.after.items.filter(({ item }) => item.uid === U.tool)).toEqual(
				result.before.items.filter(({ item }) => item.uid === U.tool),
			);
			expect(result.events.filter(({ type }) => type === "job:aborted")).toEqual([
				expect.objectContaining({
					ownerItemId: result.owner.id,
					reason: "owner-removed",
				}),
			]);
			expect(result.events.some(({ type }) => type === "job:completed")).toBe(false);
		}
	});

	it("atomically removes one idle owner without relocating independent Board peers", () => {
		let cheatsEnabled = false;

		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareIdleOwnerInputsFx();
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const removed = yield* removeCheatItemFx({
					kind: "exact",
					item: {
						itemId: owner.id,
						revision: owner.revision,
					},
				});
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const runtime = yield* readRuntimeFx();
				return {
					owner,
					removed,
					runtime,
					transition,
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.removed.id).toBe(result.owner.id);
		expect(result.transition.events[0]).toEqual({
			type: GameEventEnumSchema.enum.ItemDisappeared,
			space: result.owner.location.space,
			itemId: result.owner.id,
			itemUid: U.forge,
			location: {
				space: result.owner.location.space,
				position: {
					x: 0,
					y: 0,
				},
			},
		});
		expect(result.transition.events.slice(1)).not.toHaveLength(0);
		expect(
			result.transition.events
				.slice(1)
				.some((event) => event.type === GameEventEnumSchema.enum.ItemDisappeared),
		).toBe(false);
		expect(result.runtime.items.some((item) => item.id === result.owner.id)).toBe(false);
		expect(result.runtime.items.filter((item) => item.item.uid === U.water).length).toBe(3);
		expect(result.runtime.items.filter((item) => item.item.uid === U.tool).length).toBe(1);
		expect(
			result.runtime.items
				.filter((item) => item.item.uid === U.water || item.item.uid === U.tool)
				.every((item) => item.location.space === result.runtime.currentSpace),
		).toBe(true);
	});

	it("serializes concurrent public cheat removals of one identity", async () => {
		let cheatsEnabled = false;

		const result = await Effect.runPromise(
			Effect.gen(function* () {
				const item = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const attempts = yield* Effect.all(
					[
						Effect.result(
							removeCheatItemFx({
								kind: "exact",
								item: {
									itemId: item.id,
									revision: item.revision,
								},
							}),
						),
						Effect.result(
							removeCheatItemFx({
								kind: "exact",
								item: {
									itemId: item.id,
									revision: item.revision,
								},
							}),
						),
					],
					{
						concurrency: "unbounded",
					},
				);
				return {
					item,
					attempts,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.attempts.filter(Result.isSuccess)).toHaveLength(1);
		expect(result.attempts.filter(Result.isFailure)).toHaveLength(1);
		expect(result.runtime.items.some((item) => item.id === result.item.id)).toBe(false);
	});
});
