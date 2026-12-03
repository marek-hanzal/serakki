import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
// long-file: 323 lines; one Atmosphere scenario world: its authored Lines and the setup that drives them are read together; the formatter expands the literals.
import { Effect } from "effect";
import { z } from "zod";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn, TestConfigUids } from "~test/game-config/support/createTestConfigFn";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";

export const AtmosphereTestUids = {
	forge: 11,
	tool: 13,
	home: 21,
	room: 501,
	warm: 502,
	cold: 503,
	line: 504,
	warmPhase: 505,
	coldPhase: 506,
} as const;
/** Forge Lines navigate or remove; tool Lines select room Atmospheres. */
export const AtmosphereLineUids = {
	visit: 901,
	home: 902,
	remove: 903,
	ordered: 904,
	same: 905,
	retarget: 906,
	blocked: 907,
	spawn: 908,
	reset: 909,
	resetAgain: 910,
	cold: 911,
	removeOwner: 912,
} as const;
const A = AtmosphereTestUids;
const P = AtmosphereLineUids;

const selectionFn = (
	atmosphereUid: IdSchema.Type,
	durationMs = 60_000,
): z.infer<typeof OutcomeSchema> => ({
	type: "atmosphere",
	atmosphereUid,
	durationMs,
});
const lineFn = (uid: number, outcome: z.infer<typeof OutcomeSchema>[]) => ({
	uid,
	title: `Line ${uid}`,
	runtimeMs: 0,
	input: [],
	ui: "default" as const,
	outcome: tableFn(outcome),
});
const atmosphereFn = (uid: number, phaseUid: number, color: string) => ({
	uid,
	title: `Atmosphere ${uid}`,
	lighting: {
		shadowCapacity: 1,
		phases: [
			{
				uid: phaseUid,
				title: "All day",
				timeOfDayMs: 0,
				blend: {
					durationMs: 0,
				},
				frame: {
					maxBrightness: 0.9,
					bloom: 0.015,
					saturation: 1,
					body: {
						strength: 0.28,
					},
					board: {
						color,
						intensity: 0.5,
					},
					items: {
						color,
						intensity: 0.5,
					},
				},
			},
		],
	},
});

/** Two Inventory-owning forges in the lobby and one Atmosphere-selecting tool in the global Lab. */
const configFn = () =>
	createTestConfigFn({
		atmospheres: [
			{
				uid: TestConfigUids.atmosphere,
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
			atmosphereFn(A.warm, A.warmPhase, "#ff0000"),
			atmosphereFn(A.cold, A.coldPhase, "#0000ff"),
		],
		items: [
			{
				uid: A.forge,
				production: {
					lines: [
						lineFn(P.visit, [
							{
								type: "space",
								space: {
									type: "inventory",
									spaceUid: A.room,
								},
							},
						]),
						lineFn(P.home, [
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: A.home,
								},
							},
						]),
						lineFn(P.removeOwner, [
							{
								type: "remove",
							},
						]),
					],
				},
			},
			{
				uid: A.tool,
				production: {
					lines: [
						lineFn(A.line, [
							selectionFn(A.warm, 120_000),
						]),
						lineFn(P.remove, [
							{
								type: "remove",
							},
						]),
						lineFn(P.ordered, [
							selectionFn(A.warm),
							selectionFn(A.cold, 120_000),
						]),
						lineFn(P.same, [
							selectionFn(A.cold, 0),
						]),
						lineFn(P.retarget, [
							selectionFn(A.warm, 27_000),
						]),
						lineFn(P.blocked, [
							selectionFn(A.cold),
							{
								type: "item",
								subject: "item",
								itemUid: A.tool,
								quantity: {
									min: 99,
									max: 99,
								},
								placement: "drop",
							},
						]),
						{
							...lineFn(P.spawn, [
								{
									type: "item",
									subject: "item",
									itemUid: A.tool,
									quantity: {
										min: 1,
										max: 1,
									},
									placement: "drop",
								},
							]),
							runtimeMs: 200,
						},
						lineFn(P.reset, [
							selectionFn(A.cold),
							{
								type: "space-reset",
								spaceUid: A.room,
							},
							selectionFn(A.warm),
						]),
						lineFn(P.resetAgain, [
							{
								type: "space-reset",
								spaceUid: A.room,
							},
							selectionFn(A.warm),
						]),
						lineFn(P.cold, [
							selectionFn(A.cold),
						]),
					],
				},
			},
		],
		spaces: [
			{
				uid: A.home,
				width: 5,
				height: 2,
				board: [
					{
						itemUid: A.forge,
						x: 0,
						y: 0,
					},
					{
						itemUid: A.forge,
						x: 1,
						y: 0,
					},
				],
			},
			{
				uid: A.room,
				width: 5,
				height: 2,
				board: [
					{
						itemUid: A.tool,
						x: 0,
						y: 0,
					},
				],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: A.home,
		},
	});

/** The Board Atmosphere projection an engine publishes for one runtime Space. */
export const environmentFn = (
	engine: Effect.Success<ReturnType<typeof createStartedEngineFixtureFx>>,
	space: number,
) =>
	z
		.object({
			value: z.object({
				kind: z.literal("ready"),
				board: EngineWorkerViewSchema.shape.board.unwrap(),
			}),
		})
		.parse(
			engine.binding.decodeFn(
				engine.engine.query(
					engine.binding.encodeFn({
						op: Skb3.Query["board.read"],
						payload: {
							space,
						},
					}),
				),
			),
		).value.board.environment;

export const setupFx = Effect.fn(function* () {
	const prepared = prepareGameConfigFn(
		withTestSpaceEntrancesFn(configFn(), [
			A.room,
		]),
	);
	const engine = yield* createStartedEngineFixtureFx({
		config: prepared,
	});
	const initial = engine.readCheckpointFn();
	const home = initial.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === A.home,
		),
		lab = initial.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === A.room,
		);
	if (home === undefined || lab === undefined)
		throw new Error("Atmosphere fixture lost its Boards.");
	return {
		prepared,
		engine,
		initial,
		home: home.id,
		lab: lab.id,
		/** Starts one zero-time Line and completes it in the next step. */
		runFn: (ownerItemId: number, productionUid: number) => {
			engine.resultFn(engine.startLineFn(ownerItemId, productionUid));
			const reply = engine.advanceFn();
			engine.resultFn(reply);
			return reply;
		},
		toolFn: (space: number) => {
			const actor = engine
				.readCheckpointFn()
				.state.items.find(
					({ itemUid, location }) => itemUid === A.tool && location.space === space,
				);
			if (actor === undefined) throw new Error("Atmosphere fixture lost its actor.");
			return actor;
		},
		inventoryFn: (owner: number) => {
			const room = engine
				.readCheckpointFn()
				.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === owner && creatingDef === A.room,
				);
			if (room === undefined) throw new Error("Atmosphere fixture lost its Inventory.");
			return room.id;
		},
	};
});
