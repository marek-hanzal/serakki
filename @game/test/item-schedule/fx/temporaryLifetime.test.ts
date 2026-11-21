import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	TemporaryTestUids as U,
	createTemporaryLifetimeTestConfig,
} from "./temporaryLifetime.test/createTemporaryLifetimeTestConfig";

it("restarts empty periods, retains drag identity and restores the exact remaining duration", async () => {
	const authored = createTemporaryLifetimeTestConfig();
	authored.spaces[0].board = [
		{
			itemUid: U.temporaryPlain,
			x: 0,
			y: 0,
		},
	];
	const config = prepareGameConfigFn(authored);
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config,
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const original = engine.readCheckpointFn().state.items[0];
				if (original === undefined) throw new Error("Lifetime fixture lost its owner.");
				for (const remainingMs of [
					500,
					400,
					300,
					200,
					100,
					600,
				]) {
					const reply = engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					expect(reply.outcome.kind).toBe("ok");
					expect(reply.events).toEqual([]);
					expect(engine.readCheckpointFn().state.items[0]).toMatchObject({
						id: original.id,
						revision: original.revision,
						schedule: {
							[U.plainPhase]: {
								remainingMs,
							},
						},
					});
				}
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				const checkpoint = engine.readCheckpointFn();
				const restored = yield* createEngineFixtureFx({
					config,
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(checkpoint);
				expect(
					restored.readCheckpointFn().state.items[0]?.schedule?.[U.plainPhase]
						?.remainingMs,
				).toBe(400);
				const drop = restored.commandFn({
					op: "interaction.drop",
					payload: {
						kind: "exact",
						source: {
							itemId: original.id,
							revision: original.revision,
							location: original.location,
						},
						target: {
							kind: "slot",
							location: {
								space: original.location.space,
								position: {
									x: 1,
									y: 0,
								},
							},
							occupant: null,
						},
					},
				});
				expect(drop.outcome).toMatchObject({
					kind: "ok",
					result: {
						kind: Skb3.DropKind.move,
					},
				});
				expect(restored.readCheckpointFn().state.items[0]).toMatchObject({
					id: original.id,
					location: {
						position: {
							x: 1,
							y: 0,
						},
					},
					schedule: {
						[U.plainPhase]: {
							remainingMs: 400,
						},
					},
				});
			}),
		),
	);
});

it("publishes an interval output without implicit removal or a Production Job", async () => {
	const authored = createTemporaryLifetimeTestConfig();
	authored.spaces[0].board = [
		{
			itemUid: U.temporaryOutput,
			x: 2,
			y: 0,
		},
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
				const owner = engine.readCheckpointFn().state.items[0];
				if (owner === undefined) throw new Error("Lifetime output fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 5,
						},
					}).events,
				).toEqual([]);
				const due = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(due.outcome.kind).toBe("ok");
				const state = engine.readCheckpointFn().state;
				const output = state.items.find(({ itemUid }) => itemUid === U.result);
				if (output === undefined)
					throw new Error("Lifetime output fixture lost its output.");
				expect(due.events).toEqual([
					{
						type: "item:spawned",
						itemId: output.id,
						itemUid: U.result,
						originItemId: owner.id,
						location: output.location,
					},
				]);
				expect(state.items.some(({ id }) => id === owner.id)).toBe(true);
				expect(state.jobs).toEqual([]);
				expect(output.location).not.toEqual(owner.location);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).events,
				).toEqual([]);
			}),
		),
	);
});

it("does not retroactively age a temporary item created during the current step", async () => {
	const authored = createTemporaryLifetimeTestConfig();
	authored.spaces[0].board = [
		{
			itemUid: U.producer,
			x: 0,
			y: 0,
		},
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
				const owner = engine.readCheckpointFn().state.items[0];
				if (owner === undefined)
					throw new Error("Lifetime birth fixture lost its producer.");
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
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine
						.readCheckpointFn()
						.state.items.find(({ itemUid }) => itemUid === U.temporaryPlain)?.schedule,
				).toEqual({
					[U.plainPhase]: {
						remainingMs: 600,
					},
				});
			}),
		),
	);
});
