import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	RandomCompletionTestUids as B,
	createRandomCompletionConfig,
} from "~test/production-job/support/randomCompletionTestRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

it("continues one shared stream across issued Jobs and replays the same complete checkpoint without per-Job seeds", async () => {
	const authored = createRandomCompletionConfig();
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Random completion fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
	];
	const config = prepareGameConfigFn(authored);
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const initial = yield* createEngineFixtureFx({
					config,
				});
				expect(
					initial.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const seed = initial.readCheckpointFn();
				const owner = seed.state.items[0];
				if (owner === undefined)
					throw new Error("Random completion fixture lost its owner.");
				const run = Effect.gen(function* () {
					const engine = yield* createEngineFixtureFx({
						config,
						initial: {
							kind: "restore",
							checkpoint: seed,
						},
					});
					const start = {
						op: "production.start" as const,
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					};
					expect(engine.commandFn(start).outcome.kind).toBe("ok");
					const firstJob = engine.readCheckpointFn().state.jobs[0];
					expect(
						engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 10,
							},
						}).outcome.kind,
					).toBe("ok");
					const first = engine.readCheckpointFn();
					const outputs = first.state.items.filter(({ id }) => id !== owner.id);
					expect(outputs).toHaveLength(1);
					expect(outputs[0]).toMatchObject({
						itemUid: B.outputA,
						location: {
							position: {
								x: 1,
								y: 0,
							},
						},
					});
					expect(first.random).not.toEqual(seed.random);
					for (const item of outputs)
						expect(
							engine.commandFn({
								op: "cheat.removeItem",
								payload: {
									origin: {
										kind: "tool",
									},
									item: {
										itemId: item.id,
										revision: item.revision,
									},
								},
							}).outcome.kind,
						).toBe("ok");
					expect(engine.commandFn(start).outcome.kind).toBe("ok");
					const second = engine.readCheckpointFn();
					expect(second.state.jobs[0]?.id).not.toBe(firstJob?.id);
					expect(second.random).toEqual(first.random);
					expect(
						engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 10,
							},
						}).outcome.kind,
					).toBe("ok");
					const final = engine.readCheckpointFn();
					expect(final.state.jobs).toEqual([]);
					expect(final.state.items.length).toBeGreaterThan(1);
					expect(final.random).not.toEqual(second.random);
					return {
						first,
						second,
						final,
					};
				});
				expect(yield* run).toEqual(yield* run);
			}),
		),
	);
});

it("keeps paid work while accepted blocked completion consumes its ordinary shared RNG draws", async () => {
	const authored = createRandomCompletionConfig();
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Blocked random fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		...[
			[
				1,
				0,
			],
			[
				2,
				0,
			],
			[
				0,
				1,
			],
			[
				1,
				1,
			],
			[
				2,
				1,
			],
		].map(([x, y]) => ({
			itemUid: B.blocker,
			x,
			y,
		})),
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(authored),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const owner = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined) throw new Error("Blocked random fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const blockedReply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 10,
					},
				});
				expect(blockedReply.outcome.kind).toBe("ok");
				expect(blockedReply.events).toEqual([]);
				const blocked = engine.readCheckpointFn();
				expect(blocked.state.items).toEqual(before.state.items);
				expect(blocked.state.jobs[0]).toMatchObject({
					id: before.state.jobs[0]?.id,
					remainingMs: 0,
				});
				expect(blocked.identityCursor).toBe(before.identityCursor);
				expect(blocked.random).not.toEqual(before.random);
				for (const item of blocked.state.items.filter(
					({ itemUid }) => itemUid === B.blocker,
				))
					expect(
						engine.commandFn({
							op: "cheat.removeItem",
							payload: {
								origin: {
									kind: "tool",
								},
								item: {
									itemId: item.id,
									revision: item.revision,
								},
							},
						}).outcome.kind,
					).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toEqual([]);
				expect(engine.readCheckpointFn().state.items.length).toBeGreaterThan(1);
			}),
		),
	);
});
