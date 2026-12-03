import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

const U = {
	producerA: 11,
	producerB: 12,
	producerC: 13,
	raw: 14,
	intermediate: 15,
	final: 16,
	home: 21,
	remote: 22,
	lineA: 101,
	lineB: 102,
	lineC: 103,
	autoB: 111,
	autoC: 112,
} as const;
/** A producer whose optional Interval orders its own line once one input is present. */
const producerFn = (
	uid: number,
	lineUid: number,
	output: number,
	input?: number,
	auto?: number,
) => ({
	uid,
	ui: "production" as const,
	interval:
		auto === undefined
			? undefined
			: [
					{
						uid: auto,
						intervalMs: 100,
						type: "sequence" as const,
						outcome: [
							{
								type: "order" as const,
								target: {
									type: "self" as const,
								},
								productionUid: lineUid,
							},
						],
					},
				],
	production: {
		lines: [
			{
				uid: lineUid,
				title: "Run",
				input:
					input === undefined
						? []
						: [
								{
									type: "materials" as const,
									query: {
										distance: "far" as const,
										selector: {
											type: "item" as const,
											itemUid: input,
										},
									},
									quantity: 1,
								},
							],
				outcome: {
					type: "sequence" as const,
					outcome: [
						{
							subject: "item" as const,
							type: "item" as const,
							itemUid: output,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop" as const,
						},
					],
				},
				runtimeMs: 100,
			},
		],
	},
});

it.effect("finishes the chain in an off-screen board space without presentation settlement", () =>
	Effect.gen(function* () {
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(
				withTestSpaceEntrancesFn(
					createTestConfigFn({
						start: {
							timeOfDayMs: 43_200_000,
							currentSpaceUid: U.home,
						},
						items: [
							producerFn(U.producerA, U.lineA, U.raw),
							producerFn(U.producerB, U.lineB, U.intermediate, U.raw, U.autoB),
							producerFn(U.producerC, U.lineC, U.final, U.intermediate, U.autoC),
							{
								uid: U.raw,
							},
							{
								uid: U.intermediate,
							},
							{
								uid: U.final,
							},
						],
						spaces: [
							{
								uid: U.home,
								width: 8,
								height: 3,
							},
							{
								uid: U.remote,
								width: 8,
								height: 3,
								board: [
									U.producerA,
									U.producerB,
									U.producerC,
								].map((itemUid, index) => ({
									itemUid,
									x: index * 2,
									y: 0,
								})),
							},
						],
					}),
					[
						U.remote,
					],
				),
			),
		});
		const initial = engine.readCheckpointFn();
		const owner = initial.state.items.find(({ itemUid }) => itemUid === U.producerA);
		if (owner === undefined) throw new Error("Producer chain fixture lost its first producer.");
		engine.resultFn(engine.startLineFn(owner.id, U.lineA));
		let settledSteps = 0;
		for (; settledSteps < 100; settledSteps++) {
			engine.resultFn(engine.advanceFn());
			const { state } = engine.readCheckpointFn();
			if (state.jobs.length === 0 && state.items.some(({ itemUid }) => itemUid === U.final))
				break;
		}
		const completed = engine.readCheckpointFn();
		expect(settledSteps).toBeLessThan(100);
		expect(completed.state.jobs).toEqual([]);
		expect(completed.state.items.filter(({ itemUid }) => itemUid === U.final)).toHaveLength(1);
		expect(completed.state.currentSpace).toBe(initial.state.currentSpace);
		expect(
			completed.state.items.find(({ itemUid }) => itemUid === U.final)?.location.space,
		).toBe(owner.location.space);
	}),
);
