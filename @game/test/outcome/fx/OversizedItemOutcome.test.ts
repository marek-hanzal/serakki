import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	configFn,
	itemOutcome,
	SettlementTestUids as U,
	tableFn,
} from "./OutcomeSettlement.test/fixture";

it.effect("keeps an oversized completion ready without RNG, IDs or a partial earlier Remove", () =>
	Effect.gen(function* () {
		const authored = configFn(
			tableFn([
				{
					type: "remove",
				},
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
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(authored),
		});
		const owner = engine.readCheckpointFn().state.items[0];
		if (owner === undefined) throw new Error("Capacity fixture lost its owner.");
		engine.resultFn(engine.startLineFn(owner.id, U.run));
		const before = engine.readCheckpointFn();
		for (const steps of [
			1,
			2,
		]) {
			const reply = engine.advanceFn(steps);
			engine.resultFn(reply);
			expect(reply.events).toEqual([]);
			const blocked = engine.readCheckpointFn();
			expect(blocked.state.jobs).toMatchObject([
				{
					id: before.state.jobs[0]?.id,
					remainingMs: 0,
				},
			]);
			expect(blocked.state.items).toEqual(before.state.items);
			expect(blocked.state.spaces).toEqual(before.state.spaces);
			expect(blocked.identityCursor).toBe(before.identityCursor);
			expect(blocked.random).toEqual(before.random);
		}
		expect(engine.readCheckpointFn().state.timeOfDayMs).toBe(before.state.timeOfDayMs + 6_750);
	}),
);
