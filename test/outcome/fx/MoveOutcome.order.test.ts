import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";

const L = {
	orderedLine: 201,
	warm: 202,
	orderTool: 203,
	defaultAtmosphere: 204,
} as const;

it("orders an independent Query producer against the outer Atmosphere during Move contact", () => {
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
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const initial = yield* readRuntimeFx();
			const owner = initial.items.find(({ item }) => item.uid === U.forge);
			if (owner === undefined) throw new Error("Expected the starting forge.");
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: forgeLine.uid,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const tool = runtime.items.find(({ item }) => item.uid === U.tool);
	expect(runtime.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: tool?.id,
			productionUid: orderedRecipe,
		}),
	]);
	expect(runtime.atmosphereBySpace?.[runtime.currentSpace]?.atmosphereUid).toBe(L.warm);
});
