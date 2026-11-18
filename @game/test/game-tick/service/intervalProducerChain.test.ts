import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	ChainTestUids as U,
	intervalProducerChainTestConfig,
} from "~test/game-tick/support/intervalProducerChainTestConfig";
it("finishes the chain in an off-screen board space without presentation settlement", async () => {
	const config = structuredClone(intervalProducerChainTestConfig);
	config.start.initialSpaceUids = [
		U.home,
		U.remote,
	];
	const remote = config.spaces.find(({ uid }) => uid === U.remote);
	if (remote === undefined) throw new Error("Producer chain fixture lost its remote Board.");
	remote.board = [
		U.producerA,
		U.producerB,
		U.producerC,
	].map((itemUid, index) => ({
		itemUid,
		x: index * 2,
		y: 0,
	}));
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items.find(({ itemUid }) => itemUid === U.producerA);
				if (owner === undefined)
					throw new Error("Producer chain fixture lost its first producer.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.lineA,
						},
					}).outcome.kind,
				).toBe("ok");
				let settledSteps = 0;
				for (; settledSteps < 100; settledSteps++) {
					expect(
						engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}).outcome.kind,
					).toBe("ok");
					const { state } = engine.readCheckpointFn();
					if (
						state.jobs.length === 0 &&
						state.items.some(({ itemUid }) => itemUid === U.final)
					)
						break;
				}
				const completed = engine.readCheckpointFn();
				expect(settledSteps).toBeLessThan(100);
				expect(completed.state.jobs).toEqual([]);
				expect(
					completed.state.items.filter(({ itemUid }) => itemUid === U.final),
				).toHaveLength(1);
				expect(completed.state.currentSpace).toBe(initial.state.currentSpace);
				expect(
					completed.state.items.find(({ itemUid }) => itemUid === U.final)?.location
						.space,
				).toBe(owner.location.space);
			}),
		),
	);
});
