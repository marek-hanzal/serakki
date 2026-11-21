import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";

const U = {
	mover: 11,
	receiver: 12,
	producer: 13,
	home: 21,
	line: 201,
	orderedLine: 202,
	receive: 203,
	defaultPhase: 204,
	defaultAtmosphere: 301,
	warm: 302,
} as const;
const atmosphereFn = (uid: number) => ({
	uid,
	title: `Atmosphere ${uid}`,
	lighting: {
		shadowCapacity: 1,
		phases: [],
	},
});
const config = createTestConfigFn({
	atmospheres: [
		atmosphereFn(U.defaultAtmosphere),
		atmosphereFn(U.warm),
	],
	items: [
		{
			uid: U.mover,
			production: {
				lines: [
					{
						uid: U.line,
						title: "Warm and move",
						runtimeMs: 0,
						input: [],
						outcome: tableFn([
							{
								type: "atmosphere",
								atmosphereUid: U.warm,
								durationMs: 0,
							},
							{
								type: "move",
								target: {
									type: "item",
									itemUid: U.receiver,
								},
							},
						]),
					},
				],
			},
		},
		{
			uid: U.receiver,
			interactions: [
				{
					uid: U.receive,
					on: "receive",
					selector: {
						type: "item",
						itemUid: U.mover,
					},
					receiver: tableFn([
						{
							type: "order",
							target: {
								type: "query",
								itemUid: U.producer,
								distance: "close",
							},
							productionUid: U.orderedLine,
						},
					]),
				},
			],
		},
		{
			uid: U.producer,
			conditions: [
				{
					uid: U.defaultPhase,
					title: "Default Atmosphere",
					root: {
						type: "atmosphere-phase",
						space: {
							type: "origin",
						},
						atmosphereUid: U.defaultAtmosphere,
					},
				},
			],
			production: {
				lines: [
					{
						uid: U.orderedLine,
						title: "Ordered",
						runtimeMs: 1_000,
						input: [],
						available: U.defaultPhase,
						outcome: tableFn([]),
					},
				],
			},
		},
	],
	spaces: [
		{
			uid: U.home,
			width: 3,
			height: 1,
			board: [
				U.mover,
				U.receiver,
				U.producer,
			].map((itemUid, x) => ({
				itemUid,
				x,
				y: 0,
			})),
		},
	],
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
});

// The Order runs inside Move contact after a sibling Atmosphere change; it reads the outer pinned snapshot.
it.effect(
	"orders an independent Query producer against the outer Atmosphere during Move contact",
	() =>
		Effect.gen(function* () {
			const engine = yield* createStartedEngineFixtureFx({
				config: prepareGameConfigFn(config),
			});
			const items = engine.readCheckpointFn().state.items;
			const mover = items.find(({ itemUid }) => itemUid === U.mover);
			const producer = items.find(({ itemUid }) => itemUid === U.producer);
			if (mover === undefined || producer === undefined)
				throw new Error("Nested Order fixture lost its actors.");
			engine.resultFn(engine.startLineFn(mover.id, U.line));
			engine.resultFn(engine.advanceFn());
			const state = engine.readCheckpointFn().state;
			expect(state.jobs).toEqual([
				expect.objectContaining({
					ownerItemId: producer.id,
					productionUid: U.orderedLine,
				}),
			]);
			expect(state.atmosphereBySpace?.[state.currentSpace]?.atmosphereUid).toBe(U.warm);
		}),
);
