import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

const U = {
	workshop: 101,
	home: 201,
	build: 601,
	built: 102,
} as const;
/** `count` idle workshops whose input-free line lasts `runtimeMs` and replaces its owner with a fresh identity. */
const configFn = (count: number, runtimeMs: number) =>
	createTestConfigFn({
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: [
			{
				uid: U.workshop,
				ui: "production",
				production: {
					lines: [
						{
							uid: U.build,
							title: "Build",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "replace",
										itemUid: U.built,
									},
								],
							},
							runtimeMs,
						},
					],
				},
			},
			{
				uid: U.built,
			},
		],
		spaces: [
			{
				uid: U.home,
				width: 15,
				height: 10,
				board: Array.from(
					{
						length: count,
					},
					(_, index) => ({
						itemUid: U.workshop,
						x: index % 15,
						y: Math.floor(index / 15),
					}),
				),
			},
		],
	});

it.effect.each([
	{
		count: 3,
		durationMs: 3_600_000,
		title: "advances an immutable multi-job step and retains the full6000-step budget in one commit",
	},
	{
		count: 12,
		durationMs: 100,
		title: "completes tied jobs by stable ID without implicitly starting any future work",
	},
])("$title", ({ count, durationMs }) =>
	Effect.gen(function* () {
		const prepared = prepareGameConfigFn(configFn(count, durationMs));
		const initial = yield* createStartedEngineFixtureFx({
			config: prepared,
		});
		for (const owner of initial.readCheckpointFn().state.items)
			initial.resultFn(initial.startLineFn(owner.id, U.build));
		const paid = initial.readCheckpointFn();
		const reversed = {
			...paid,
			state: {
				...paid.state,
				jobs: [
					...paid.state.jobs,
				].reverse(),
				items: [
					...paid.state.items,
				].reverse(),
			},
		};
		const engine = yield* createEngineFixtureFx({
			config: prepared,
			initial: {
				kind: "restore",
				checkpoint: reversed,
			},
		});
		const reply = engine.advanceFn();
		expect(reply.outcome.kind).toBe("ok");
		const advanced = engine.readCheckpointFn();
		expect(paid.state.jobs.every(({ remainingMs }) => remainingMs === durationMs)).toBe(true);
		if (durationMs === 100) {
			expect(advanced.state.jobs).toEqual([]);
			// Each completion issues its replacement identity, so ascending identities replay the completion order.
			expect(
				[
					...advanced.state.items,
				]
					.sort((a, b) => a.id - b.id)
					.map(({ itemUid, location }) => [
						itemUid,
						location,
					]),
			).toEqual(
				[
					...paid.state.jobs,
				]
					.sort((a, b) => a.id - b.id)
					.map(({ ownerItemId }) => [
						U.built,
						paid.state.items.find(({ id }) => id === ownerItemId)?.location,
					]),
			);
			engine.resultFn(engine.advanceFn(10));
			expect(engine.readCheckpointFn().state.jobs).toEqual([]);
		} else {
			expect(advanced.state.jobs).toHaveLength(3);
			expect(
				advanced.state.jobs.every(({ remainingMs }) => remainingMs === durationMs - 100),
			).toBe(true);
			expect(advanced.state.items).toEqual(reversed.state.items);
			const manual = engine.advanceFn(6000);
			expect(manual.outcome.kind).toBe("ok");
			expect(manual.sequence).toBe(advanced.sequence + 1);
			expect(
				engine
					.readCheckpointFn()
					.state.jobs.every(({ remainingMs }) => remainingMs === durationMs - 600_100),
			).toBe(true);
			expect(engine.readCheckpointFn().state.timeOfDayMs).toBe(advanced.state.timeOfDayMs + 13_500_000);
		}
	}),
);
