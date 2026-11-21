import { Effect } from "effect";
import { expect, it } from "vitest";
import { isMatching, P } from "ts-pattern";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createSessionConfigFn } from "~test/game-session/fx/createGameSession.test/fixture";

it("publishes the complete removed Item, including changes made inside the removal transaction", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createSessionConfigFn(5000);
				config.counters = [
					{
						uid: 70,
						title: "Hits",
					},
				];
				const item = config.items[1]!;
				item.counters = [
					{
						uid: 70,
						initial: 2,
						min: 0,
						max: 10,
					},
				];
				item.interval = [
					{
						uid: 71,
						intervalMs: 5000,
						type: "sequence",
						outcome: [],
					},
				];
				item.production!.lines[0]!.outcome = {
					type: "sequence",
					outcome: [
						{
							type: "counter",
							counterUid: 70,
							delta: 5,
						},
						{
							type: "remove",
						},
					],
				};
				const fixture = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					fixture.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const before = fixture.readCheckpointFn(),
					initial = before.state.items[0]!;
				expect(
					fixture.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: initial.id,
							productionUid: 30,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const reply = fixture.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 50,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				expect(fixture.readCheckpointFn().state.items).toEqual([]);
				const removed = reply.events.filter(
					isMatching({
						type: "item:removed",
						snapshot: P._,
					}),
				);
				expect(removed).toHaveLength(1);
				const terminal = StateItemSchema.parse(removed[0]?.snapshot);
				expect(terminal).toMatchObject({
					id: initial.id,
					itemUid: 1,
					location: initial.location,
					counters: {
						70: {
							min: 0,
							max: 10,
							value: 7,
						},
					},
					schedule: {
						71: {
							remainingMs: 100,
						},
					},
				});
				expect(terminal.revision).not.toBe(initial.revision);
				expect(initial.schedule?.[71]?.remainingMs).toBe(5000);
				const retained = fixture.binding.encodeFn(terminal);
				expect(
					fixture.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(fixture.binding.encodeFn(terminal)).toEqual(retained);
				expect(before.state.items[0]?.counters?.[70]?.value).toBe(2);
			}),
		),
	);
});
it("does not publish a removed snapshot when the enclosing transaction fails", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createSessionConfigFn();
				config.spaces.push({
					...config.spaces[0]!,
					uid: 11,
					title: "Broken replacement",
					board: [
						{
							itemUid: 2,
							x: 0,
							y: 0,
						},
						{
							itemUid: 999,
							x: 1,
							y: 0,
						},
					],
				});
				const fixture = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				fixture.commandFn({
					op: "game.start",
					payload: {},
				});
				const before = fixture.readCheckpointFn();
				const reply = fixture.commandFn({
					op: "studio.resetSpace",
					payload: {
						space: before.state.currentSpace,
						spaceUid: 11,
					},
				});
				expect(reply.outcome).toEqual({
					kind: "error",
					error: [
						EngineErrorCode.ItemNotFoundError,
						[
							Skb3.FailureField.itemUid,
							999,
						],
					],
				});
				expect(reply.events).toEqual([]);
				const after = fixture.readCheckpointFn();
				expect(after.state).toEqual(before.state);
				expect(after.sequence).toBe(before.sequence);
				expect(after.random).toEqual(before.random);
				expect(after.identityCursor).toBeGreaterThan(before.identityCursor);

				const reset = fixture.commandFn({
					op: "studio.resetSpace",
					payload: {
						space: after.state.currentSpace,
						spaceUid: config.start.currentSpaceUid,
					},
				});
				expect(reset.outcome.kind).toBe("ok");
				const { items } = fixture.readCheckpointFn().state;
				expect(items).toHaveLength(1);
				expect(items[0]!.id).toBeGreaterThan(after.identityCursor);
				expect(items[0]!.revision).toBeGreaterThan(after.identityCursor);
			}),
		),
	);
});
