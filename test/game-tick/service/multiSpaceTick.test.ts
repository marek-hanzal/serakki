import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	multiSpaceTestConfig,
	MultiSpaceTestUids as U,
} from "~test/space/support/multiSpaceTestConfig";

it("completes active jobs outside the presented space", async () => {
	const config = structuredClone(multiSpaceTestConfig);
	config.start.initialSpaceUids = [
		U.home,
		U.room2,
	];
	const remote = config.spaces.find(({ uid }) => uid === U.room2);
	if (remote === undefined) throw new Error("Remote work fixture lost its Board.");
	remote.board = [
		{
			itemUid: U.worker,
			x: 0,
			y: 0,
		},
	];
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
				const worker = initial.state.items.find(({ itemUid }) => itemUid === U.worker);
				if (worker === undefined) throw new Error("Remote work fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: worker.id,
							productionUid: U.run,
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
				const { state } = engine.readCheckpointFn();
				expect(state.currentSpace).toBe(initial.state.currentSpace);
				expect(state.jobs).toEqual([]);
				expect(
					state.items.some(
						({ itemUid, location }) =>
							itemUid === U.log && location.space === worker.location.space,
					),
				).toBe(true);
				expect(
					state.items.some(
						({ itemUid, location }) =>
							itemUid === U.log && location.space === state.currentSpace,
					),
				).toBe(false);
			}),
		),
	);
});
it("ages timers and applies explicit ending output outside the presented space", async () => {
	const config = structuredClone(multiSpaceTestConfig);
	config.start.initialSpaceUids = [
		U.home,
		U.room3,
	];
	const remote = config.spaces.find(({ uid }) => uid === U.room3);
	if (remote === undefined) throw new Error("Remote lifetime fixture lost its Board.");
	remote.board = [
		{
			itemUid: U.temporary,
			x: 1,
			y: 0,
		},
	];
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
				const temporary = initial.state.items.find(
					({ itemUid }) => itemUid === U.temporary,
				);
				if (temporary === undefined)
					throw new Error("Remote lifetime fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 6,
						},
					}).outcome.kind,
				).toBe("ok");
				const { state } = engine.readCheckpointFn();
				expect(state.currentSpace).toBe(initial.state.currentSpace);
				expect(state.items.some(({ id }) => id === temporary.id)).toBe(false);
				expect(
					state.items.some(
						({ itemUid, location }) =>
							itemUid === U.log && location.space === temporary.location.space,
					),
				).toBe(true);
			}),
		),
	);
});
