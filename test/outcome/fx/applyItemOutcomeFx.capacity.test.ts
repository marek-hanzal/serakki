import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	configFn,
	itemOutcome,
	SettlementTestUids as U,
	tableFn,
} from "./OutcomeSettlement.test/fixture";

it.each([
	false,
	true,
])(
	"keeps an oversized completion ready without RNG, IDs or partial Remove (%s)",
	async (removeFirst) => {
		const authored = configFn(
			tableFn([
				...(removeFirst
					? [
							{
								type: "remove" as const,
							},
						]
					: []),
				{
					...itemOutcome,
					placement: "random",
					quantity: {
						min: 4_294_967_296,
						max: 4_294_967_296,
					},
				},
			]),
		);
		const home = authored.spaces.find(({ uid }) => uid === U.home);
		if (home === undefined) throw new Error("Capacity fixture lost its home.");
		home.board = [
			{
				itemUid: U.owner,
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
					if (owner === undefined) throw new Error("Capacity fixture lost its owner.");
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: U.run,
							},
						}).outcome.kind,
					).toBe("ok");
					const before = engine.readCheckpointFn();
					for (const steps of [
						1,
						2,
					]) {
						const reply = engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps,
							},
						});
						expect(reply.outcome.kind).toBe("ok");
						expect(reply.events).toEqual([]);
						const blocked = engine.readCheckpointFn();
						expect(blocked.state.jobs).toHaveLength(1);
						expect(blocked.state.jobs[0]).toMatchObject({
							id: before.state.jobs[0]?.id,
							remainingMs: 0,
						});
						expect(blocked.state.items).toEqual(before.state.items);
						expect(blocked.state.spaces).toEqual(before.state.spaces);
						expect(blocked.identityCursor).toBe(before.identityCursor);
						expect(blocked.random).toEqual(before.random);
					}
					expect(engine.readCheckpointFn().state.time).toBe(before.state.time + 0.1125);
				}),
			),
		);
	},
);
