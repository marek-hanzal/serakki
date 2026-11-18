import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
const L = {
	orderedLine: 201,
	warm: 202,
	orderTool: 203,
	defaultAtmosphere: 204,
} as const;

it("orders an independent Query producer against the outer Atmosphere during Move contact", async () => {
	const source = createJobTestConfig(0);
	const [forgeLine] = source.items[U.forge].production!.lines;
	const orderedRecipe = L.orderedLine;
	const config = GameConfigSchema.parse({
		...source,
		atmospheres: [
			...source.atmospheres,
			{
				...source.atmospheres[0],
				uid: L.warm,
				title: "Warm",
			},
		],
		spaces: source.spaces.map((space) =>
			space.uid === U.home
				? {
						...space,
						board: [
							{
								itemUid: U.forge,
								x: 0,
								y: 0,
							},
							{
								itemUid: U.water,
								x: 1,
								y: 0,
							},
							{
								itemUid: U.tool,
								x: 2,
								y: 0,
							},
						],
					}
				: space,
		),
		items: {
			...source.items,
			[U.forge]: {
				...source.items[U.forge],
				production: {
					lines: [
						{
							...forgeLine,
							input: [],
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "atmosphere",
										atmosphereUid: L.warm,
										duration: 0,
									},
									{
										type: "move",
										target: {
											type: "item",
											itemUid: U.water,
										},
									},
								],
							},
						},
					],
				},
			},
			[U.water]: {
				...source.items[U.water],
				interactions: [
					{
						uid: L.orderTool,
						on: "receive",
						selector: {
							type: "item",
							itemUid: U.forge,
						},
						receiver: {
							type: "sequence",
							outcome: [
								{
									type: "order",
									target: {
										type: "query",
										itemUid: U.tool,
										distance: "close",
									},
									productionUid: orderedRecipe,
								},
							],
						},
					},
				],
			},
			[U.tool]: {
				...source.items[U.tool],
				conditions: [
					{
						uid: L.defaultAtmosphere,
						title: "Default Atmosphere",
						root: {
							type: "atmosphere-phase",
							space: {
								type: "origin",
							},
							atmosphereUid: U.atmosphere,
						},
					},
				],
				production: {
					lines: [
						{
							...forgeLine,
							uid: orderedRecipe,
							input: [],
							available: L.defaultAtmosphere,
							runWhile: undefined,
						},
					],
				},
			},
		},
	});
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
				const owner = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined) throw new Error("Nested Order fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: forgeLine.uid,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const state = engine.readCheckpointFn().state;
				const tool = state.items.find(({ itemUid }) => itemUid === U.tool);
				expect(state.jobs).toEqual([
					expect.objectContaining({
						ownerItemId: tool?.id,
						productionUid: orderedRecipe,
					}),
				]);
				expect(state.atmosphereBySpace?.[state.currentSpace]?.atmosphereUid).toBe(L.warm);
			}),
		),
	);
});
