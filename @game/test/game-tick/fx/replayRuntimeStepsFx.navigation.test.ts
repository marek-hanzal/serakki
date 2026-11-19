import { z } from "zod";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { timeConditions } from "~test/condition/support/timeConditions";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { readSpaceInstanceIdFn } from "~test/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const U = {
	outward: 11,
	inward: 12,
	start: 21,
	remote: 22,
	room2: 23,
	atmosphere: 31,
	hero: 41,
	outwardLine: 101,
	inwardLine: 102,
} as const;
const base = (uid: number, title: string) => ({
	ui: "detail",
	trigger: "open",
	uid,
	title,
	description: title,
	artwork: {
		scale: 1,
		materialUid: uid + 40,
	},
});
const line = (uid: number, space: z.infer<typeof SpaceDestinationSchema>) => ({
	uid,
	title: String(uid),
	input: [],
	outcome: {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 1,
						outcome: [
							{
								type: "space",
								space,
							},
						],
					},
				],
			},
		],
	},
});
const createConfigFn = (destination: z.infer<typeof SpaceDestinationSchema>) =>
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			U.outward,
			U.inward,
		].map((uid) => createTestMaterial(uid + 40, uid + 50)),
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: U.atmosphere,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: U.hero,
		},
		meta: {
			id: "navigation-replay",
			title: "Navigation replay",
			defaultSpaceSize: {
				width: 3,
				height: 1,
			},
		},
		spaces: [
			{
				atmosphereUid: U.atmosphere,
				uid: U.start,
				title: "Start",
				width: 3,
				height: 1,
				board: [],
			},
			{
				uid: U.remote,
				title: "remote",
				width: 3,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.room2,
				title: "room-2",
				width: 3,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: U.start,
			initialSpaceUids: [
				U.start,
			],
		},
		items: {
			[U.outward]: {
				...timeConditions({
					daytime: 1001,
					daytimeRuleSet: 1002,
					nighttime: 1003,
					nighttimeRuleSet: 1004,
				}),
				...base(U.outward, "outward"),

				production: {
					lines: [
						{
							...line(U.outwardLine, {
								type: "space",
								spaceUid: U.remote,
							}),
							uid: U.outwardLine,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			[U.inward]: {
				...timeConditions({
					daytime: 1101,
					daytimeRuleSet: 1102,
					nighttime: 1103,
					nighttimeRuleSet: 1104,
				}),
				...base(U.inward, "inward"),

				production: {
					lines: [
						{
							...line(U.inwardLine, destination),
							uid: U.inwardLine,
							runtimeMs: 200,
							ui: "default",
						},
					],
				},
			},
		},
	});
const runFn = (steps: number[], destination: z.infer<typeof SpaceDestinationSchema> = "previous") =>
	Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createConfigFn(destination);
				config.spaces[0].board = [
					{
						itemUid: U.outward,
						x: 0,
						y: 0,
					},
					{
						itemUid: U.inward,
						x: 1,
						y: 0,
					},
				];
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
				for (const [itemUid, productionUid] of [
					[
						U.outward,
						U.outwardLine,
					],
					[
						U.inward,
						U.inwardLine,
					],
				]) {
					const owner = initial.state.items.find((item) => item.itemUid === itemUid);
					if (owner === undefined) throw new Error("Navigation fixture lost its owner.");
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid,
							},
						}).outcome.kind,
					).toBe("ok");
				}
				let events: ReturnType<typeof engine.commandFn>["events"] = [];
				for (const elapsedMs of steps) {
					const reply = engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: elapsedMs / SimulationStepMs,
						},
					});
					expect(reply.outcome.kind).toBe("ok");
					events = reply.events;
				}
				const { state } = engine.readCheckpointFn();
				return {
					events: eventTagsFn(events).filter(
						({ type }) => type === "current-space:changed",
					),
					spaces: state.spaces,
					time: state.time,
					currentSpace: state.currentSpace,
					previousSpace: state.previousSpace,
					jobs: state.jobs.length,
				};
			}),
		),
	);
it("settles Previous Space between navigation steps sharing one publication", async () => {
	const split = await runFn([
		100,
		SimulationStepMs * 2,
	]);
	const grouped = await runFn([
		100 + SimulationStepMs * 2,
	]);
	expect(grouped).toMatchObject({
		time: 720 + (1 + (SimulationStepMs * 2) / 100) * 0.0375,
		currentSpace: readSpaceInstanceIdFn({
			spaces: grouped.spaces,
			spaceUid: U.start,
		}),
		previousSpace: readSpaceInstanceIdFn({
			spaces: grouped.spaces,
			spaceUid: U.remote,
		}),
		jobs: 0,
	});
	expect(grouped.currentSpace).toBe(split.currentSpace);
	expect(grouped.previousSpace).toBe(split.previousSpace);
	// The outer transition is net-zero, despite navigation in both complete steps.
	expect(grouped.events).toEqual([]);
});

it("does not overwrite the last fixed step's history with the outer transaction origin", async () => {
	const split = await runFn(
		[
			100,
			SimulationStepMs * 2,
		],
		{
			type: "space",
			spaceUid: U.room2,
		},
	);
	const grouped = await runFn(
		[
			100 + SimulationStepMs * 2,
		],
		{
			type: "space",
			spaceUid: U.room2,
		},
	);
	expect(grouped).toMatchObject({
		time: 720 + (1 + (SimulationStepMs * 2) / 100) * 0.0375,
		currentSpace: readSpaceInstanceIdFn({
			spaces: grouped.spaces,
			spaceUid: U.room2,
		}),
		previousSpace: readSpaceInstanceIdFn({
			spaces: grouped.spaces,
			spaceUid: U.remote,
		}),
		jobs: 0,
	});
	expect(grouped.previousSpace).toBe(split.previousSpace);
	expect(grouped.events).toEqual([
		{
			type: "current-space:changed",
			previousSpace: readSpaceInstanceIdFn({
				spaces: grouped.spaces,
				spaceUid: U.start,
			}),
			currentSpace: readSpaceInstanceIdFn({
				spaces: grouped.spaces,
				spaceUid: U.room2,
			}),
		},
	]);
});

function eventTagsFn(events: readonly unknown[]) {
	return z
		.array(
			z
				.object({
					type: z.string(),
				})
				.catchall(z.unknown()),
		)
		.parse(events);
}
